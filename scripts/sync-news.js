const fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,".."),FILE=path.join(ROOT,"news","pub_news.json");
async function syncNews(){let news=[];try{news=JSON.parse(fs.readFileSync(FILE,"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}if(!Array.isArray(news))throw new Error("Local news data is invalid.");const local=news.map(item=>{let image=item.image;if(typeof image==="string"&&/^https?:\/\//i.test(image)){image="/uploads/news/"+path.basename(new URL(image).pathname);}return {...item,image};});fs.mkdirSync(path.dirname(FILE),{recursive:true});fs.writeFileSync(FILE,JSON.stringify(local,null,2)+"\n");console.log("Validated "+local.length+" locally stored news items.");return {count:local.length,newsPath:FILE};}
if(require.main===module)syncNews().catch(e=>{console.error("[sync-news]",e.message);process.exit(1);});
module.exports={syncNews};
