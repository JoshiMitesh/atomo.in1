const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ROOT=path.join(__dirname,"..",".."),TEAM=path.join(ROOT,"public/data/team-members.json"),PRESS=path.join(ROOT,"public/data/press-kit-items.json");
const TEAM_DIR=path.join(ROOT,"public/uploads/team"),PRESS_DIR=path.join(ROOT,"public/uploads/press-kit");
const defaults=[
{id:"santosh-ahire",name:"Santosh Ahire",role:"CTO",image:"/assets/team/santosh-ahire.png",linkedin:"https://www.linkedin.com/in/ssahire3/"},
{id:"anjalee-shaniyara",name:"Anjalee Shaniyara",role:"Founder Office Associate",image:"/assets/team/anjalee-shaniyara.png",linkedin:"https://www.linkedin.com/in/anjalee-shaniyara/"},
{id:"savan-patel",name:"Savan Patel",role:"AI/ML Developer",image:"/assets/team/savan-patel.png",linkedin:""},
{id:"neha-pal",name:"Neha Pal",role:"Python & AI Developer",image:"/assets/team/neha-pal.png",linkedin:"https://www.linkedin.com/in/neha-pal-9a8243289/"},
{id:"mahi-patel",name:"Mahi Patel",role:"BDE",image:"/assets/team/mahi-patel.png",linkedin:"https://www.linkedin.com/in/mahi-patel-4466812b0/"},
{id:"krish-prajapati",name:"Krish Prajapati",role:"AI/ML Developer",image:"/assets/team/krish-prajapati.png",linkedin:"https://www.linkedin.com/in/krish-prajapati-498851264/"}];
function read(file,fallback){try{const x=JSON.parse(fs.readFileSync(file,"utf8"));return Array.isArray(x)?x:fallback}catch(e){if(e.code==="ENOENT")return fallback;throw e}}
function write(file,data){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+"."+process.pid+".tmp";fs.writeFileSync(tmp,JSON.stringify(data,null,2)+"\n",{mode:0o600});fs.renameSync(tmp,file)}
function save(data,dir,prefix,types,max){if(typeof data!=="string"||data.length>max*1.4+1000)throw Error("File too large");const m=data.match(/^data:([\w.+/-]+);base64,([A-Za-z0-9+/=]+)$/);if(!m||!types.includes(m[1].toLowerCase()))throw Error("Unsupported file type");const b=Buffer.from(m[2],"base64");if(!b.length||b.length>max)throw Error("File too large");const ext={"image/jpeg":".jpg","image/png":".png","image/webp":".webp","image/gif":".gif","application/pdf":".pdf","application/zip":".zip","application/x-zip-compressed":".zip"}[m[1].toLowerCase()];fs.mkdirSync(dir,{recursive:true});const n=prefix+"-"+Date.now()+"-"+crypto.randomBytes(5).toString("hex")+ext;fs.writeFileSync(path.join(dir,n),b,{flag:"wx",mode:0o644});return n}
function readTeamMembers(){return read(TEAM,defaults)}
function saveTeamMember(v){const a=readTeamMembers(),id=String(v.id||crypto.randomUUID()),name=String(v.name||"").trim(),role=String(v.role||"").trim(),linkedin=String(v.linkedin||"").trim();if(!name||!role)throw Error("Name and designation are required");if(linkedin){let u;try{u=new URL(linkedin)}catch{throw Error("Invalid LinkedIn URL")}if(!["linkedin.com","www.linkedin.com"].includes(u.hostname))throw Error("Invalid LinkedIn URL")}const old=a.find(x=>x.id===id);let image=old?.image||"";if(v.imageData)image="/uploads/team/"+save(v.imageData,TEAM_DIR,"team",["image/jpeg","image/png","image/webp","image/gif"],5*1024*1024);if(!image)throw Error("Upload a photo");const item={id,name,role,linkedin,image};write(TEAM,old?a.map(x=>x.id===id?item:x):[...a,item]);return item}
function deleteTeamMember(id){const a=readTeamMembers(),x=a.find(v=>v.id===id);if(!x)return false;write(TEAM,a.filter(v=>v.id!==id));if(x.image?.startsWith("/uploads/team/")){const f=path.join(TEAM_DIR,path.basename(x.image));if(fs.existsSync(f))fs.unlinkSync(f)}return true}
function readPressKitItems(){return read(PRESS,[])}
const PRESS_SLOTS=[
{id:"about-atomo",title:"About Atomo"},{id:"atomo-logo",title:"Atomo Logo"},
{id:"founders-profile",title:"Founder's Profile"},{id:"founders-pictures",title:"Founder's Pictures"},
{id:"team-pictures",title:"Atomo Team Pictures"},{id:"brand-guidelines",title:"Atomo Brand Guidelines"},
{id:"product-photos",title:"Product Photos"},{id:"company-profile",title:"Company Profile"},
{id:"product-card",title:"Atomo Product Card"}];
function createPressKitItem(v){
 const slot=PRESS_SLOTS.find(x=>x.id===v.slot),fileName=path.basename(String(v.fileName||"file")).replace(/[^\\w.-]/g,"-");
 if(!slot||!v.fileData)throw Error("Choose a resource and upload its file");
 const n=save(v.fileData,PRESS_DIR,"press",["image/jpeg","image/png","image/webp","image/gif","application/pdf","application/zip","application/x-zip-compressed"],12*1024*1024);
 const all=readPressKitItems(),old=all.find(x=>x.slot===slot.id),item={id:slot.id,slot:slot.id,title:slot.title,description:"",fileName,url:"/uploads/press-kit/"+n};
 write(PRESS,old?all.map(x=>x.slot===slot.id?item:x):[...all,item]);
 if(old?.url?.startsWith("/uploads/press-kit/")){const previous=path.join(PRESS_DIR,path.basename(old.url));if(fs.existsSync(previous))fs.unlinkSync(previous)}
 return item
}
function deletePressKitItem(id){const a=readPressKitItems(),x=a.find(v=>v.id===id);if(!x)return false;write(PRESS,a.filter(v=>v.id!==id));if(x.url?.startsWith("/uploads/press-kit/")){const f=path.join(PRESS_DIR,path.basename(x.url));if(fs.existsSync(f))fs.unlinkSync(f)}return true}
function getPressKitDownload(id){const item=readPressKitItems().find(x=>x.id===id);if(!item||!item.url?.startsWith("/uploads/press-kit/"))return null;return {path:path.join(PRESS_DIR,path.basename(item.url)),fileName:item.fileName||item.title||"Atomo-Press-Kit"};}
module.exports={readTeamMembers,saveTeamMember,deleteTeamMember,readPressKitItems,createPressKitItem,deletePressKitItem,getPressKitDownload};
