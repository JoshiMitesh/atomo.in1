#!/usr/bin/env node
const fs=require("fs");
const path=require("path");
const ROOT=path.join(__dirname,"..");
const BLOG_SOURCE=process.env.BLOG_PUBLISHER_SOURCE||"/var/www/atomo-publishers/Blog/Blog_publisher";
const NEWS_SOURCE=process.env.NEWS_PUBLISHER_SOURCE||"/var/www/atomo-publishers/news_publisher";
const BLOG_DEST=path.join(ROOT,"public","data");
const BLOG_UPLOAD_DEST=path.join(ROOT,"public","uploads","blogs");
const NEWS_DEST=path.join(ROOT,"news","pub_news.json");
const NEWS_UPLOAD_DEST=path.join(ROOT,"public","uploads","news");
function readJson(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
function copyTree(source,destination){if(!fs.existsSync(source))throw new Error("Missing publisher source: "+source);fs.mkdirSync(destination,{recursive:true});for(const name of fs.readdirSync(source)){const from=path.join(source,name),to=path.join(destination,name);const stat=fs.statSync(from);if(stat.isDirectory())copyTree(from,to);else if(!fs.existsSync(to))fs.copyFileSync(from,to);}}
function safeName(value){return String(value||"").replace(/[^a-zA-Z0-9._-]/g,"");}
function main(){
 const blogs=readJson(path.join(BLOG_SOURCE,"data","blogs.json"));
 const news=readJson(path.join(NEWS_SOURCE,"news.json"));
 if(!Array.isArray(blogs)||!Array.isArray(news))throw new Error("Publisher JSON must contain arrays.");
 fs.mkdirSync(BLOG_DEST,{recursive:true});fs.mkdirSync(BLOG_UPLOAD_DEST,{recursive:true});fs.mkdirSync(path.dirname(NEWS_DEST),{recursive:true});fs.mkdirSync(NEWS_UPLOAD_DEST,{recursive:true});
 copyTree(path.join(BLOG_SOURCE,"uploads"),BLOG_UPLOAD_DEST);copyTree(path.join(NEWS_SOURCE,"uploads"),NEWS_UPLOAD_DEST);
 const detailDir=path.join(BLOG_DEST,"blogs");fs.mkdirSync(detailDir,{recursive:true});
 const list=blogs.map(blog=>{const slug=String(blog.slug||blog.id||"article").replace(/[^a-zA-Z0-9_-]/g,"-");const image=safeName(path.basename(String(blog.image||"")));const full={...blog,image:image?"/uploads/blogs/"+image:null};fs.writeFileSync(path.join(detailDir,slug+".json"),JSON.stringify(full),"utf8");const {content,...summary}=full;return summary;});
 fs.writeFileSync(path.join(BLOG_DEST,"blogs-list.json"),JSON.stringify(list,null,2)+"\n");
 const migratedNews=news.map(item=>{let image=item.image||null;if(image){const name=safeName(path.basename(String(image).split("?")[0]));image=name?"/uploads/news/"+name:null;}return {...item,image};});
 fs.writeFileSync(NEWS_DEST,JSON.stringify(migratedNews,null,2)+"\n");
 console.log("Migrated "+blogs.length+" blogs and "+news.length+" news items.");
 console.log("Existing destination images were preserved; only missing files were copied.");
 console.log("Blog list: "+path.join(BLOG_DEST,"blogs-list.json"));
 console.log("News data: "+NEWS_DEST);
}
try{main();}catch(error){console.error("[publisher migration]",error.message);process.exit(1);}
