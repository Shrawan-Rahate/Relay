import {test} from "node:test";
import assert from "node:assert/strict";
import {validateProduction} from "../src/config.js";
import {createApp} from "../src/app.js";
import type {ProjectsDatabase} from "../src/projects.js";
import request from "supertest";

test("production rejects legacy, missing and privileged configuration",()=>{
  const env={NODE_ENV:"production",CLIENT_ORIGIN:"https://relay.example",RELAY_AUTH_MODE:"supabase",
    SUPABASE_URL:"https://auth.example",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_test"};
  validateProduction(env);
  for(const patch of [{RELAY_AUTH_MODE:"legacy"},{CLIENT_ORIGIN:"http://relay.example"},{SUPABASE_URL:""},{SUPABASE_PUBLISHABLE_KEY:"sb_secret_test"}])
    assert.throws(()=>validateProduction({...env,...patch}));
});
test("readiness fails closed without affecting liveness or leaking diagnostics",async()=>{
  const db={$queryRaw:async()=>{throw Error("internal details")}} as unknown as ProjectsDatabase;
  const app=createApp(db,{authMode:"legacy"});
  assert.equal((await request(app).get("/api/health")).status,200);
  const response=await request(app).get("/api/ready");
  assert.equal(response.status,503);
  assert.deepEqual(response.body,{status:"unavailable"});
});
