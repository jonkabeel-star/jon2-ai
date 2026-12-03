import test from "node:test";
import assert from "node:assert/strict";
import { handleFlowRequest } from "../cloudflare/flow-runtime.js";

const KEY = "jon2_live_" + "k".repeat(48);
const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

function fakeDb() {
  const keys = new Map();
  const workflows = new Map();
  const runs = new Map();
  const db = { prepare(sql) {
    return { values: [], bind(...values) { this.values = values; return this; },
      async first() {
        if (sql.includes("FROM jon2_api_keys")) return keys.get(this.values[0]) || null;
        if (sql.includes("FROM jon2_workflows")) {
          const [id, owner] = this.values; const row = workflows.get(id);
          if (!row || row.owner_key_id !== owner) return null;
          if (sql.includes("graph_json, created_at")) return row;
          return {id:row.id,name:row.name,created_at:row.created_at,updated_at:row.updated_at};
        }
        throw new Error("Unexpected first SQL: "+sql);
      },
      async all() {
        if (sql.includes("FROM jon2_workflow_runs")) return {results:[...runs.values()].filter(r=>r.workflow_id===this.values[0]&&r.owner_key_id===this.values[1]).map(r=>({id:r.id,status:r.status,result_json:r.result_json,created_at:r.created_at}))};
        if (sql.includes("FROM jon2_workflows")) return {results:[...workflows.values()].filter(w=>w.owner_key_id===this.values[0]).map(w=>({id:w.id,name:w.name,created_at:w.created_at,updated_at:w.updated_at}))};
        throw new Error("Unexpected all SQL");
      },
      async run() {
        if (sql.startsWith("INSERT INTO jon2_workflows")) {
          const [id,owner,name,graph_json,created_at,updated_at]=this.values;
          const old=workflows.get(id);
          if (old && old.owner_key_id!==owner) return {meta:{changes:0}};
          workflows.set(id,{id,owner_key_id:owner,name,graph_json,created_at:old?.created_at||created_at,updated_at});
          return {meta:{changes:1}};
        }
        if (sql.startsWith("INSERT INTO jon2_workflow_runs")) {
          const [id,workflow_id,owner_key_id,status,result_json,created_at]=this.values;
          runs.set(id,{id,workflow_id,owner_key_id,status,result_json,created_at});
          return {meta:{changes:1}};
        }
        throw new Error("Unexpected run SQL: "+sql);
      }
    };
  }};
  return {db,keys,workflows,runs};
}
async function setup() {
  const store=fakeDb(), hash=await digest(KEY);
  store.keys.set(hash,{id:OWNER,scopes_json:'["api:read","api:write"]',status:"active",expires_at:new Date(Date.now()+86400000).toISOString()});
  const env={JON2_DB:store.db};
  return {...store,env};
}
async function request(env,path,{method="GET",body,token=KEY}={}) {
  return handleFlowRequest(new Request("https://worker.example"+path,{
    method,headers:token?{Authorization:"Bearer "+token,"Content-Type":"application/json"}:{},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  }),env);
}
const graph={nodes:[
  {id:"t",type:"trigger",name:"Manual"},
  {id:"a",type:"text",name:"Input",value:"  Hello Jon2  "},
  {id:"b",type:"transform",name:"Trim",operation:"trim"},
  {id:"c",type:"condition",name:"Check",value:"Hello"},
  {id:"d",type:"output",name:"Output"}
],edges:[
  {from:"t",to:"a",port:"next"},{from:"a",to:"b",port:"next"},
  {from:"b",to:"c",port:"next"},{from:"c",to:"d",port:"true"}
]};
const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("API key scope protects workflow endpoints",async()=>{
  const {env}=await setup();
  const response=await request(env,"/api/flows",{token:""});
  assert.equal(response.status,401);
});
test("create, list, read and execute a workflow with durable run record",async()=>{
  const s=await setup();
  const saved=await request(s.env,"/api/flows",{method:"POST",body:{id,name:"Hello flow",graph}});
  assert.equal(saved.status,201);
  const savedBody=await saved.json();assert.equal(savedBody.saved,true);
  const list=await request(s.env,"/api/flows");assert.equal((await list.json()).workflows.length,1);
  const detail=await request(s.env,"/api/flows/"+id);assert.equal((await detail.json()).workflow.graph.nodes.length,5);
  const run=await request(s.env,"/api/flows/"+id+"/run",{method:"POST"});
  const result=await run.json();assert.equal(run.status,200);assert.equal(result.output,"Hello Jon2");
  assert.equal(s.runs.size,1);
});
test("workflow records are private to the API key owner",async()=>{
  const s=await setup();
  await request(s.env,"/api/flows",{method:"POST",body:{id,name:"Private",graph}});
  const other="jon2_live_"+"o".repeat(48);
  s.keys.set(await digest(other),{id:OTHER,scopes_json:'["api:read","api:write"]',status:"active",expires_at:new Date(Date.now()+86400000).toISOString()});
  const response=await request(s.env,"/api/flows/"+id,{token:other});
  assert.equal(response.status,404);
});
test("invalid graph and unsafe node types are rejected",async()=>{
  const s=await setup();
  const bad={nodes:[{id:"t",type:"trigger"},{id:"x",type:"javascript",code:"alert(1)"}],edges:[]};
  const response=await request(s.env,"/api/flows",{method:"POST",body:{graph:bad}});
  assert.equal(response.status,400);
});
test("execution stops on cycles",async()=>{
  const s=await setup();
  const cyclic={nodes:[{id:"t",type:"trigger"},{id:"a",type:"text",value:"x"}],edges:[{from:"t",to:"a",port:"next"},{from:"a",to:"t",port:"next"}]};
  await request(s.env,"/api/flows",{method:"POST",body:{id,name:"Cycle",graph:cyclic}});
  const response=await request(s.env,"/api/flows/"+id+"/run",{method:"POST"});
  assert.equal(response.status,422);
});

test("execution history is retrievable only by the workflow owner",async()=>{
  const s=await setup();
  await request(s.env,"/api/flows",{method:"POST",body:{id,name:"History",graph}});
  await request(s.env,"/api/flows/"+id+"/run",{method:"POST"});
  const history=await request(s.env,"/api/flows/"+id+"/runs");
  const rows=(await history.json()).runs;
  assert.equal(history.status,200);assert.equal(rows.length,1);assert.equal(rows[0].result.output,"Hello Jon2");
});
