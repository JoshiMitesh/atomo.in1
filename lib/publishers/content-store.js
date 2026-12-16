const fs=require("fs"),path=require("path"),crypto=require("crypto"),zlib=require("zlib");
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
const HIDDEN_PRESS_SLOTS=new Set(["team-pictures","company-profile","product-card"]);
function readPressKitItems(){return read(PRESS,[]).filter(item=>!HIDDEN_PRESS_SLOTS.has(item.slot||item.id))}
const PRESS_SLOTS=[
{id:"about-atomo",title:"About Atomo"},{id:"atomo-logo",title:"Atomo Logo"},
{id:"founders-profile",title:"Founder's Profile"},{id:"founders-pictures",title:"Founder's Pictures"},
{id:"brand-guidelines",title:"Atomo Brand Guidelines"},
{id:"product-photos",title:"Product Photos"},
{id:"product-photos",title:"Product Photos"}];
function crc32(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function makeZip(entries){
 const locals=[],centrals=[];let offset=0;
 for(const entry of entries){
  const name=Buffer.from(entry.name.replace(/\\/g,"/"),"utf8"),data=Buffer.from(entry.data.split(",")[1]||"","base64");
  const compressed=zlib.deflateRawSync(data),crc=crc32(data),lh=Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(0x0800,6);lh.writeUInt16LE(8,8);lh.writeUInt32LE(crc,14);lh.writeUInt32LE(compressed.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(name.length,26);
  locals.push(lh,name,compressed);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(0x0800,8);ch.writeUInt16LE(8,10);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(compressed.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(name.length,28);ch.writeUInt32LE(offset,42);
  centrals.push(ch,name);offset+=lh.length+name.length+compressed.length;
 }
 const central=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,central,end]);
}
function createPressKitItem(v){
 const slot=PRESS_SLOTS.find(x=>x.id===v.slot);if(!slot)throw Error("Choose a Press Kit resource");
 let n,fileName;
 if(Array.isArray(v.folderFiles)&&v.folderFiles.length){
  const files=v.folderFiles;if(files.length>2000)throw Error("Folder contains too many files");
  let total=0;for(const f of files){if(typeof f.data!=="string"||!/^data:[^;]+;base64,/.test(f.data))throw Error("Invalid folder file");total+=Buffer.from(f.data.split(",")[1]||"","base64").length;}
  if(total>50*1024*1024)throw Error("Folder must be 50 MB or smaller");
  const zip=makeZip(files.map(f=>({name:String(f.path||f.name||"file").replace(/\\/g,"/").split("/").filter(part=>part&&part!=="."&&part!=="..").join("/"),data:f.data})));
  fs.mkdirSync(PRESS_DIR,{recursive:true});n="press-"+Date.now()+"-"+crypto.randomBytes(5).toString("hex")+".zip";fs.writeFileSync(path.join(PRESS_DIR,n),zip,{flag:"wx",mode:0o644});fileName=String(v.folderName||slot.title).replace(/[^\w.-]/g,"-")+".zip";
 }else{
  if(!v.fileData)throw Error("Choose a file or folder to upload");
  const ext=String(v.fileName||"file").toLowerCase().endsWith(".zip")?"application/zip":null;
  const mime=String(v.fileData).match(/^data:([^;]+);base64,/ )?.[1]?.toLowerCase();
  if(!["image/jpeg","image/png","image/webp","image/gif","application/pdf","application/zip","application/x-zip-compressed"].includes(mime))throw Error("Unsupported file type");
  n=save(v.fileData,PRESS_DIR,"press",["image/jpeg","image/png","image/webp","image/gif","application/pdf","application/zip","application/x-zip-compressed"],50*1024*1024);fileName=path.basename(String(v.fileName||"file")).replace(/[^\w.-]/g,"-");
 }
 const all=readPressKitItems(),old=all.find(x=>x.slot===slot.id),item={id:slot.id,slot:slot.id,title:slot.title,description:"",fileName,url:"/uploads/press-kit/"+n};
 write(PRESS,old?all.map(x=>x.slot===slot.id?item:x):[...all,item]);
 if(old?.url?.startsWith("/uploads/press-kit/")){const previous=path.join(PRESS_DIR,path.basename(old.url));if(fs.existsSync(previous))fs.unlinkSync(previous)}
 return item
}
function deletePressKitItem(id){const a=readPressKitItems(),x=a.find(v=>v.id===id);if(!x)return false;write(PRESS,a.filter(v=>v.id!==id));if(x.url?.startsWith("/uploads/press-kit/")){const f=path.join(PRESS_DIR,path.basename(x.url));if(fs.existsSync(f))fs.unlinkSync(f)}return true}
function getPressKitDownload(id){const item=readPressKitItems().find(x=>x.id===id);if(!item||!item.url?.startsWith("/uploads/press-kit/"))return null;return {path:path.join(PRESS_DIR,path.basename(item.url)),fileName:item.fileName||item.title||"Atomo-Press-Kit"};}
module.exports={readTeamMembers,saveTeamMember,deleteTeamMember,readPressKitItems,createPressKitItem,deletePressKitItem,getPressKitDownload};
