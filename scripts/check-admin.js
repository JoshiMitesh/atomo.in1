const required=["ADMIN_USERNAME","ADMIN_PASSWORD","ADMIN_SESSION_SECRET"];
const missing=required.filter((key)=>!process.env[key]);
if(missing.length){console.error("Missing admin environment variables: "+missing.join(", "));process.exit(1);}
if(process.env.ADMIN_SESSION_SECRET.length<32){console.error("ADMIN_SESSION_SECRET must contain at least 32 characters.");process.exit(1);}
console.log("Admin environment configuration is present.");
