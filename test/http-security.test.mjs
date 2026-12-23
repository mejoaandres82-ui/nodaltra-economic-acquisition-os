import test from "node:test";
import assert from "node:assert/strict";
import { handleAgriApi } from "../src/agri/http.mjs";

async function requestLogout({origin,cookie}={}) {
  const headers={host:"nodaltra.example"};
  if(origin!==undefined)headers.origin=origin;
  if(cookie!==undefined)headers.cookie=cookie;
  const req={method:"POST",headers};
  const res={
    headers:{},statusCode:null,body:null,writableEnded:false,
    setHeader(name,value){this.headers[name]=value;}
  };
  const send=(response,status,body)=>{
    response.statusCode=status;response.body=body;response.writableEnded=true;return true;
  };
  const handled=await handleAgriApi({
    req,res,url:new URL("https://nodaltra.example/api/v1/auth/logout"),
    readBody:async()=>({}),send
  });
  return {handled,res};
}

async function requestPreAuth(path,origin) {
  const req={method:"POST",headers:{host:"nodaltra.example",origin}};
  const res={headers:{},statusCode:null,body:null,writableEnded:false,setHeader(name,value){this.headers[name]=value;}};
  const send=(response,status,body)=>{response.statusCode=status;response.body=body;response.writableEnded=true;return true;};
  const handled=await handleAgriApi({req,res,url:new URL("https://nodaltra.example"+path),readBody:async()=>({}),send});
  return {handled,res};
}

test("cross-origin login, bootstrap and tenant registration are rejected before reading credentials",async()=>{
  for(const path of ["/api/v1/auth/login","/api/v1/auth/bootstrap","/api/v1/tenants/register"]){
    const {handled,res}=await requestPreAuth(path,"https://attacker.example");
    assert.equal(handled,true);
    assert.equal(res.statusCode,403,path+" must reject a foreign Origin.");
  }
});

test("same-origin logout expires the HttpOnly session cookie",async()=>{
  const {handled,res}=await requestLogout({
    origin:"https://nodaltra.example",cookie:"nodaltra_access=existing-session"
  });
  assert.equal(handled,true);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.loggedOut,true);
  assert.match(res.headers["Set-Cookie"],/HttpOnly/);
  assert.match(res.headers["Set-Cookie"],/SameSite=Strict/);
  assert.match(res.headers["Set-Cookie"],/Path=\/api\/v1/);
  assert.match(res.headers["Set-Cookie"],/Max-Age=0/);
});

test("cross-origin logout is rejected and leaves the cookie unchanged",async()=>{
  const {res}=await requestLogout({
    origin:"https://attacker.example",cookie:"nodaltra_access=existing-session"
  });
  assert.equal(res.statusCode,403);
  assert.equal(res.headers["Set-Cookie"],undefined);
});

test("cookie-authenticated logout without an Origin header is rejected",async()=>{
  const {res}=await requestLogout({cookie:"nodaltra_access=existing-session"});
  assert.equal(res.statusCode,403);
});

test("non-cookie API clients can call logout without a browser Origin header",async()=>{
  const {res}=await requestLogout({});
  assert.equal(res.statusCode,200);
  assert.equal(res.body.loggedOut,true);
});
