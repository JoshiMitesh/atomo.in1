const express=require("express");
const path=require("path");
const {COOKIE,configured,safeEqual,issue,cookieOptions,requireAdmin}=require("./auth");
const {readBlogs,publishBlog,deleteBlog,readNews,publishNews,deleteNews}=require("./store");
const {readTeamMembers,saveTeamMember,deleteTeamMember,readPressKitItems,createPressKitItem,deletePressKitItem}=require("./content-store");
const {openDatabase}=require("../payments/booking-store");
const router=express.Router();
const ROOT=path.join(__dirname,"..","..");
const view=name=>path.join(ROOT,"views","admin",name);
const attempts=new Map();
router.use((req,_res,next)=>{req.cookies={};for(const pair of String(req.headers.cookie||"").split(";")){const i=pair.indexOf("=");if(i>0)req.cookies[pair.slice(0,i).trim()]=decodeURIComponent(pair.slice(i+1).trim());}next();});
router.get("/login",(_req,res)=>{if(!configured())return res.status(503).send("Admin login is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD and a random ADMIN_SESSION_SECRET of at least 32 characters.");res.sendFile(view("login.html"));});
router.post("/login",express.urlencoded({extended:false}), (req,res)=>{if(!configured())return res.status(503).send("Admin login is not configured.");const now=Date.now(),key=req.ip;let a=attempts.get(key);if(a&&a.until>now&&a.count>=10)return res.status(429).send("Too many sign-in attempts. Try again later.");const valid=safeEqual(req.body.username,process.env.ADMIN_USERNAME)&&safeEqual(req.body.password,process.env.ADMIN_PASSWORD);if(!valid){if(!a||a.until<=now)a={count:0,until:now+15*60*1000};a.count++;attempts.set(key,a);return res.status(401).sendFile(view("login.html"));}attempts.delete(key);res.cookie(COOKIE,issue(process.env.ADMIN_USERNAME),cookieOptions(req));return res.redirect("/admin");});
router.post("/logout",requireAdmin,(req,res)=>{res.clearCookie(COOKIE,{path:"/admin",httpOnly:true,secure:req.secure||req.headers["x-forwarded-proto"]==="https",sameSite:"strict"});res.redirect("/admin/login");});
router.get("/",requireAdmin,(_req,res)=>res.sendFile(view("dashboard.html")));
router.get("/api/summary",requireAdmin,(_req,res)=>{const db=openDatabase();try{const b=db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN payment_status='captured' THEN 1 ELSE 0 END) paid FROM prebookings").get();res.json({bookings:b.total||0,paidBookings:b.paid||0,blogs:readBlogs().length,news:readNews().length});}finally{db.close();}});
router.post("/api/bookings/:orderId/reconcile",requireAdmin,async(req,res)=>{
  const orderId=String(req.params.orderId||"");
  if(!/^order_[A-Za-z0-9]+$/.test(orderId))return res.status(400).json({error:"Invalid Razorpay order ID."});
  try{
    const {getBookingByOrderId,recordCapturedPayment}=require("../payments/booking-store");
    const booking=getBookingByOrderId(orderId);
    if(!booking)return res.status(404).json({error:"No saved booking exists for this order."});
    if(booking.paymentStatus==="captured"){
      let invoice={sent:false,reason:"not_attempted"};
      try{invoice=await require("../payments/gmail-invoice").sendAdvanceInvoiceEmail(booking.bookingReference);}
      catch(error){console.error("[admin-reconciliation] Invoice email retry failed:",error.message);invoice={sent:false,reason:"send_failed"};}
      return res.json({reconciled:false,alreadyCaptured:true,bookingReference:booking.bookingReference,invoice});
    }
    const {getRazorpayClient,calculateAmount}=require("../payments/razorpay");
    const {client,config}=getRazorpayClient();
    const [order,paymentsResponse]=await Promise.all([
      client.orders.fetch(orderId),
      client.orders.fetchPayments(orderId),
    ]);
    const payments=Array.isArray(paymentsResponse?.items)?paymentsResponse.items:[];
    const captured=payments.filter(p=>p.status==="captured"&&p.order_id===orderId);
    if(captured.length===0)return res.json({reconciled:false,reason:"no_captured_payment"});
    if(captured.length!==1)return res.status(409).json({error:"Multiple captured payments found. Manual review is required."});
    const payment=captured[0];
    const notes=order.notes||{};
    const expectedAmount=calculateAmount(booking.quantity);
    if(
      order.id!==orderId||order.status!=="paid"||order.amount!==expectedAmount||
      order.currency!==config.currency||payment.amount!==expectedAmount||
      payment.currency!==config.currency||notes.purpose!=="atomo_prebooking"||
      notes.product_slug!==booking.productSlug||notes.product_name!==booking.productName||
      Number(notes.quantity)!==booking.quantity||booking.productSlug!=="electron"||
      booking.amount!==expectedAmount||booking.currency!==config.currency
    ){
      return res.status(409).json({error:"Razorpay records do not match the saved booking. Manual review is required."});
    }
    const saved=recordCapturedPayment({orderId,paymentId:payment.id,amount:payment.amount,currency:payment.currency});
    let invoice={sent:false,reason:"not_attempted"};
    try{invoice=await require("../payments/gmail-invoice").sendAdvanceInvoiceEmail(saved.bookingReference);}
    catch(error){console.error("[admin-reconciliation] Invoice email failed:",error.message);invoice={sent:false,reason:"send_failed"};}
    return res.json({reconciled:true,bookingReference:saved.bookingReference,paymentId:payment.id,invoice});
  }catch(error){
    console.error("[admin-reconciliation] Razorpay reconciliation failed:",error.message);
    return res.status(502).json({error:"Unable to reconcile this booking with Razorpay. Please retry later."});
  }
});
router.post("/api/bookings/:bookingReference/issue-final-invoice",requireAdmin,async(req,res)=>{
  try{
    const result=await require("../payments/final-invoice").sendFinalInvoiceEmail(req.params.bookingReference);
    return res.json({success:true,invoice:result});
  }catch(error){
    const message=String(error.message||"");
    const status=/not found/i.test(message)?404:
      /already allocated|already applied|inconsistent|status changed/i.test(message)?409:400;
    return res.status(status).json({error:message||"Unable to issue final invoice."});
  }
});
router.post("/api/bookings/:bookingReference/allocate-advance",requireAdmin,(req,res)=>{
  try{
    const {allocateAdvanceCredit}=require("../payments/advance-credit");
    const result=allocateAdvanceCredit({
      bookingReference:req.params.bookingReference,
      finalInvoiceReference:req.body?.finalInvoiceReference,
    });
    return res.json({success:true,allocation:result});
  }catch(error){
    const message=String(error.message||"");
    const status=/not found/i.test(message)?404:
      /already been allocated|already applied|status changed/i.test(message)?409:400;
    return res.status(status).json({error:message||"Unable to allocate advance credit."});
  }
});
router.get("/api/bookings",requireAdmin,(_req,res)=>{const db=openDatabase();try{require("../payments/final-invoice").ensureFinalInvoiceTables(db);res.json(db.prepare("SELECT booking_reference bookingReference,razorpay_order_id orderId,razorpay_payment_id paymentId,product_slug productSlug,product_name productName,quantity,amount_minor amount,currency,customer_name customerName,customer_email customerEmail,customer_phone customerPhone,company,booking_status bookingStatus,payment_status paymentStatus,advance_credit_status advanceCreditStatus,amount_credited_minor amountCredited,(SELECT final_invoice_reference FROM advance_credit_allocations a WHERE a.booking_reference=prebookings.booking_reference) finalInvoiceReference,(SELECT email_sent_at FROM final_invoice_issues f WHERE f.booking_reference=prebookings.booking_reference) finalInvoiceEmailSentAt,invoice_reference invoiceReference,created_at createdAt,paid_at paidAt FROM prebookings ORDER BY id DESC LIMIT 500").all());}finally{db.close();}});
router.get("/api/blogs",requireAdmin,(_req,res)=>res.json(readBlogs()));
router.post("/api/blogs",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,blog:publishBlog(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/blogs/:id",requireAdmin,(req,res)=>res.json({success:deleteBlog(req.params.id)}));
router.post("/api/linkedin-preview",requireAdmin,async(req,res)=>{try{const {fetchLinkedInPost}=require("./linkedin");res.json(await fetchLinkedInPost(req.body?.url));}catch(e){res.status(422).json({error:e.message||"Could not import this LinkedIn post."});}});
router.get("/api/news",requireAdmin,(_req,res)=>res.json(readNews()));
router.post("/api/news",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,news:publishNews(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/news/:id",requireAdmin,(req,res)=>res.json({success:deleteNews(req.params.id)}));
router.get("/api/team",requireAdmin,(_req,res)=>res.json(readTeamMembers()));
router.post("/api/team",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,member:saveTeamMember(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/team/:id",requireAdmin,(req,res)=>res.json({success:deleteTeamMember(req.params.id)}));
router.get("/api/press-kit",requireAdmin,(_req,res)=>res.json(readPressKitItems()));
router.post("/api/press-kit",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,item:createPressKitItem(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/press-kit/:id",requireAdmin,(req,res)=>res.json({success:deletePressKitItem(req.params.id)}));
module.exports=router;
