const express=require("express");
const path=require("path");
const {COOKIE,configured,safeEqual,issue,cookieOptions,requireAdmin}=require("./auth");
const {readBlogs,publishBlog,deleteBlog,readNews,uploadNewsImage,publishNews,deleteNews}=require("./store");
const {readTeamMembers,saveTeamMember,deleteTeamMember,readPressKitItems,createPressKitItem,deletePressKitItem}=require("./content-store");
const {readOrbitCompanies,saveOrbitCompany,deleteOrbitCompany}=require("./orbit-store");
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
router.get("/bookings/:bookingReference",requireAdmin,(req,res)=>{if(!/^ATM-[A-F0-9]{12}$/i.test(String(req.params.bookingReference||"")))return res.status(400).send("Invalid booking reference.");res.sendFile(view("booking-details.html"));});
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

router.post("/api/bookings/:bookingReference/confirm",requireAdmin,(req,res)=>{
  const reference=String(req.params.bookingReference||"").trim().toUpperCase();
  if(!/^ATM-[A-F0-9]{12}$/.test(reference))
    return res.status(400).json({error:"Invalid booking reference."});

  const db=openDatabase();
  try{
    require("../payments/final-invoice").ensureFinalInvoiceTables(db);
    require("../payments/balance-payment").ensureBalancePaymentTables(db);

    const result=db.transaction(()=>{
      const booking=db.prepare(`
        SELECT booking_reference bookingReference,product_slug productSlug,
          booking_status bookingStatus,payment_status paymentStatus,
          advance_credit_status advanceCreditStatus,
          amount_credited_minor amountCredited,amount_minor advanceAmount,currency
        FROM prebookings WHERE booking_reference=?
      `).get(reference);

      if(!booking)return {status:404,error:"Booking not found."};
      if(booking.bookingStatus==="confirmed")
        return {status:200,alreadyConfirmed:true};

      if(booking.bookingStatus!=="payment_received_pending_confirmation" ||
         booking.paymentStatus!=="captured" || booking.productSlug!=="electron" ||
         booking.currency!=="USD" || booking.advanceCreditStatus!=="applied"){
        return {status:409,error:"Booking is not eligible for confirmation. Verify its captured advance payment and applied credit."};
      }

      const allocation=db.prepare(`
        SELECT final_invoice_reference finalInvoiceReference,amount_minor amount,currency
        FROM advance_credit_allocations WHERE booking_reference=?
      `).get(reference);

      const invoice=db.prepare(`
        SELECT final_invoice_reference finalInvoiceReference,
          product_total_minor productTotal,advance_credit_minor advanceCredit,
          balance_due_minor balanceDue,currency
        FROM final_invoice_issues WHERE booking_reference=?
      `).get(reference);

      if(!allocation || !invoice ||
         allocation.finalInvoiceReference!==invoice.finalInvoiceReference ||
         allocation.currency!=="USD" || invoice.currency!=="USD" ||
         allocation.amount!==booking.amountCredited ||
         allocation.amount!==booking.advanceAmount ||
         invoice.advanceCredit!==allocation.amount ||
         !Number.isSafeInteger(invoice.productTotal) ||
         invoice.productTotal<=0 ||
         invoice.balanceDue!==invoice.productTotal-invoice.advanceCredit ||
         invoice.balanceDue<0){
        return {status:409,error:"Advance credit allocation and final invoice do not match. Manual review is required."};
      }

      const balance=db.prepare(`
        SELECT amount_minor amount,amount_paid_minor amountPaid,currency,status,
          payment_id paymentId,paid_at paidAt
        FROM balance_payment_links
        WHERE booking_reference=? ORDER BY id DESC LIMIT 1
      `).get(reference);

      if(!balance || balance.status!=="paid" ||
         balance.currency!==invoice.currency ||
         balance.amount!==invoice.balanceDue ||
         balance.amountPaid!==invoice.balanceDue ||
         !balance.paymentId || !balance.paidAt){
        return {status:409,error:"The final invoice balance is not fully paid. Booking remains awaiting confirmation."};
      }

      const updated=db.prepare(`
        UPDATE prebookings
        SET booking_status='confirmed',updated_at=CURRENT_TIMESTAMP
        WHERE booking_reference=?
          AND booking_status='payment_received_pending_confirmation'
          AND payment_status='captured'
          AND advance_credit_status='applied'
      `).run(reference);

      if(updated.changes!==1){
        const current=db.prepare(
          "SELECT booking_status bookingStatus FROM prebookings WHERE booking_reference=?"
        ).get(reference);
        if(current?.bookingStatus==="confirmed")
          return {status:200,alreadyConfirmed:true};
        return {status:409,error:"Booking status changed during confirmation. Refresh and retry."};
      }

      return {status:200,alreadyConfirmed:false};
    })();

    if(result.status!==200)
      return res.status(result.status).json({error:result.error});

    return res.json({
      success:true,
      alreadyConfirmed:result.alreadyConfirmed,
      bookingReference:reference,
      bookingStatus:"confirmed"
    });
  }catch(error){
    console.error("[admin-booking-confirmation] Failed:",error.message);
    return res.status(500).json({
      error:"Unable to confirm this booking. Please retry or review its payment records."
    });
  }finally{
    db.close();
  }
});

router.post("/api/bookings/:bookingReference/reconcile-balance",requireAdmin,async(req,res)=>{
  try{
    const result=await require("../payments/balance-payment").reconcileBalancePayment(req.params.bookingReference);
    return res.json({success:true,...result});
  }catch(error){
    const message=String(error.message||"");
    const status=/not found/i.test(message)?404:/manual review|does not match|no existing balance/i.test(message)?409:502;
    console.error("[admin-balance-reconciliation] Failed:",message);
    return res.status(status).json({error:message||"Unable to reconcile the balance payment with Razorpay."});
  }
});
router.post("/api/bookings/:bookingReference/issue-final-invoice",requireAdmin,async(req,res)=>{
  try{
    const result=await require("../payments/balance-payment").sendBalancePaymentEmail(req.params.bookingReference);
    const {invoice, balancePayment, emailSent, emailReason, alreadyPaid}=result;
    return res.json({success:true,invoice:{...invoice,booking:undefined},balancePayment,emailSent,emailReason,alreadyPaid});
  }catch(error){
    const message=String(error.message||"");
    const status=/not found/i.test(message)?404:
      /already allocated|already applied|inconsistent|status changed|manual review/i.test(message)?409:400;
    return res.status(status).json({error:message||"Unable to issue final invoice and balance payment link."});
  }
});
router.post("/api/bookings/:bookingReference/send-balance-reminder",requireAdmin,async(req,res)=>{
  try{
    const result=await require("../payments/balance-payment").sendBalancePaymentEmail(req.params.bookingReference,{reminder:true});
    return res.json({success:true,balancePayment:result.balancePayment,emailSent:result.emailSent,emailReason:result.emailReason,alreadyPaid:result.alreadyPaid});
  }catch(error){
    const message=String(error.message||"");
    const status=/not found/i.test(message)?404:/manual review|does not match/i.test(message)?409:400;
    return res.status(status).json({error:message||"Unable to send balance reminder."});
  }
});
router.get("/api/bookings/:bookingReference/transactions",requireAdmin,async(req,res)=>{
  try{
    const {getBookingByReference}=require("../payments/booking-store");
    const booking=getBookingByReference(req.params.bookingReference);
    if(!booking)return res.status(404).json({error:"Booking not found."});
    const db=openDatabase();
    let invoice,balance;
    try{
      require("../payments/final-invoice").ensureFinalInvoiceTables(db);
      require("../payments/balance-payment").ensureBalancePaymentTables(db);
      invoice=db.prepare("SELECT final_invoice_reference finalInvoiceReference,product_total_minor productTotal,advance_credit_minor advanceCredit,balance_due_minor balanceDue,currency,issued_at issuedAt,email_sent_at emailSentAt FROM final_invoice_issues WHERE booking_reference=?").get(req.params.bookingReference)||null;
      balance=require("../payments/balance-payment").getBalancePaymentHistory(req.params.bookingReference);
    }finally{db.close();}

    const transactions=[];
    let transactionSync={available:false};
    try{
      const {client}=require("../payments/razorpay").getRazorpayClient();
      const advanceResponse=await client.orders.fetchPayments(booking.orderId);
      const advancePayments=Array.isArray(advanceResponse?.items)?advanceResponse.items:[];
      for(const payment of advancePayments){
        transactions.push({
          stage:"advance",invoiceNumber:booking.invoiceReference||null,paymentId:payment.id||null,status:payment.status||"unknown",
          amount:Number(payment.amount||booking.amount),currency:payment.currency||booking.currency,
          createdAt:payment.created_at?new Date(Number(payment.created_at)*1000).toISOString():null,
          method:payment.method||null,errorCode:payment.error_code||null,
          errorDescription:payment.error_description||payment.error_reason||null
        });
      }
      for(const link of balance.links||[]){
        try{
          const remote=await client.paymentLink.fetch(link.paymentLinkId);
          for(const item of (Array.isArray(remote.payments)?remote.payments:[])){
            const paymentId=item.payment_id||item.id;
            let payment=item;
            if(paymentId){
              try{payment=await client.payments.fetch(paymentId);}catch{}
            }
            transactions.push({
              stage:"balance",invoiceNumber:invoice?.finalInvoiceReference||null,paymentId:payment.id||paymentId||null,
              status:payment.status||item.status||"unknown",
              amount:Number(payment.amount||item.amount||link.amount),
              currency:payment.currency||item.currency||link.currency,
              createdAt:payment.created_at?new Date(Number(payment.created_at)*1000).toISOString():null,
              method:payment.method||null,errorCode:payment.error_code||null,
              errorDescription:payment.error_description||payment.error_reason||null,
              paymentLinkId:link.paymentLinkId
            });
          }
        }catch(error){
          console.warn("[admin-transaction-history] Balance link lookup failed:",error.message);
        }
      }
      const seen=new Set(transactions.map(x=>x.paymentId).filter(Boolean));
      if(booking.paymentId&&!seen.has(booking.paymentId)){
        transactions.push({stage:"advance",invoiceNumber:booking.invoiceReference||null,paymentId:booking.paymentId,status:booking.paymentStatus,
          amount:booking.amount,currency:booking.currency,createdAt:booking.paidAt||null});
      }
      for(const link of balance.links||[]){
        if(link.paymentId&&!seen.has(link.paymentId)){
          transactions.push({stage:"balance",invoiceNumber:invoice?.finalInvoiceReference||null,paymentId:link.paymentId,status:link.status,
            amount:link.amountPaid||link.amount,currency:link.currency,createdAt:link.paidAt||null,
            paymentLinkId:link.paymentLinkId});
        }
      }
      transactions.sort((a,b)=>String(a.createdAt||"").localeCompare(String(b.createdAt||"")));
      transactionSync={available:true};
    }catch(error){
      console.warn("[admin-transaction-history] Live Razorpay lookup unavailable:", require("../payments/razorpay").describeRazorpayError(error));
      transactionSync={available:false,message:"Live Razorpay transaction details could not be refreshed. Showing saved payment records."};
      if(booking.paymentId){
        transactions.push({stage:"advance",invoiceNumber:booking.invoiceReference||null,paymentId:booking.paymentId,status:booking.paymentStatus,
          amount:booking.amount,currency:booking.currency,createdAt:booking.paidAt||null});
      }
      for(const link of balance.links||[]){
        if(link.paymentId)transactions.push({stage:"balance",invoiceNumber:invoice?.finalInvoiceReference||null,paymentId:link.paymentId,status:link.status,
          amount:link.amountPaid||link.amount,currency:link.currency,createdAt:link.paidAt||null,
          paymentLinkId:link.paymentLinkId});
      }
    }
    return res.json({booking,invoice,balance,transactions,transactionSync});
  }catch(error){
    console.error("[admin-transaction-history] Failed:",error.message);
    return res.status(500).json({error:"Unable to load transaction history."});
  }
});
router.get("/api/bookings",requireAdmin,(_req,res)=>{
  const db=openDatabase();
  try{
    require("../payments/final-invoice").ensureFinalInvoiceTables(db);
    require("../payments/balance-payment").ensureBalancePaymentTables(db);
    res.json(db.prepare(`
      SELECT p.booking_reference bookingReference,p.razorpay_order_id orderId,p.razorpay_payment_id paymentId,
        p.product_slug productSlug,p.product_name productName,p.quantity,p.amount_minor amount,p.currency,
        p.customer_name customerName,p.customer_email customerEmail,p.customer_phone customerPhone,p.company,
        p.booking_status bookingStatus,p.payment_status paymentStatus,p.advance_credit_status advanceCreditStatus,
        p.amount_credited_minor amountCredited,
        (SELECT final_invoice_reference FROM final_invoice_issues f WHERE f.booking_reference=p.booking_reference) finalInvoiceReference,
        (SELECT email_sent_at FROM final_invoice_issues f WHERE f.booking_reference=p.booking_reference) finalInvoiceEmailSentAt,
        (SELECT razorpay_payment_link_id FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balancePaymentLinkId,
        (SELECT short_url FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balancePaymentUrl,
        (SELECT amount_minor FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balanceDue,
        (SELECT product_total_minor FROM final_invoice_issues f WHERE f.booking_reference=p.booking_reference) productTotal,
        (SELECT status FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balancePaymentStatus,
        (SELECT payment_id FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balancePaymentId,
        (SELECT last_email_sent_at FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balanceLastEmailSentAt,
        (SELECT reminder_count FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) balanceReminderCount,
        CASE WHEN (SELECT last_email_sent_at FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1) IS NOT NULL
          AND datetime((SELECT last_email_sent_at FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1), '+24 hours') <= datetime('now')
          AND COALESCE((SELECT status FROM balance_payment_links l WHERE l.booking_reference=p.booking_reference ORDER BY l.id DESC LIMIT 1),'') NOT IN ('paid','cancelled','expired')
          THEN 1 ELSE 0 END reminderReady,
        p.invoice_reference invoiceReference,p.created_at createdAt,p.paid_at paidAt
      FROM prebookings p ORDER BY p.id DESC LIMIT 500
    `).all());
  }finally{db.close();}
});
router.get("/api/blogs",requireAdmin,(_req,res)=>res.json(readBlogs()));
router.post("/api/blogs",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,blog:publishBlog(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/blogs/:id",requireAdmin,(req,res)=>res.json({success:deleteBlog(req.params.id)}));
router.post("/api/linkedin-preview",requireAdmin,async(req,res)=>{try{const {fetchLinkedInPost}=require("./linkedin");res.json(await fetchLinkedInPost(req.body?.url));}catch(e){res.status(422).json({error:e.message||"Could not import this LinkedIn post."});}});
router.post("/api/news/upload",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,imagePath:uploadNewsImage(req.body?.imageData)});}catch(e){res.status(400).json({error:e.message});}});
router.get("/api/news",requireAdmin,(_req,res)=>res.json(readNews()));
router.post("/api/news",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,news:publishNews(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/news/:id",requireAdmin,(req,res)=>res.json({success:deleteNews(req.params.id)}));
router.get("/api/team",requireAdmin,(_req,res)=>res.json(readTeamMembers()));
router.post("/api/team",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,member:saveTeamMember(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/team/:id",requireAdmin,(req,res)=>res.json({success:deleteTeamMember(req.params.id)}));
router.get("/api/press-kit",requireAdmin,(_req,res)=>res.json(readPressKitItems()));
router.post("/api/press-kit",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,item:createPressKitItem(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/press-kit/:id",requireAdmin,(req,res)=>res.json({success:deletePressKitItem(req.params.id)}));

router.get("/api/orbit-companies",requireAdmin,(_req,res)=>res.json(readOrbitCompanies()));
router.post("/api/orbit-companies",requireAdmin,(req,res)=>{try{res.status(201).json({success:true,company:saveOrbitCompany(req.body||{})});}catch(e){res.status(400).json({error:e.message});}});
router.delete("/api/orbit-companies/:id",requireAdmin,(req,res)=>res.json({success:deleteOrbitCompany(req.params.id)}));

module.exports=router;
