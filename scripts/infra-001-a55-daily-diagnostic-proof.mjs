import assert from 'node:assert/strict';
import {getDailyFanatical} from '../api/fanatical-prices-public.js';
const ids=Array.from({length:21},(_,i)=>String(i+1)),original=globalThis.fetch;
const response=(status,data,session='')=>({status,headers:{get:()=>session},text:async()=>data?'data: '+JSON.stringify(data):''});
function mock(failAt,status=429){
 let calls=0;globalThis.fetch=async()=>{calls++;if(calls===failAt)return response(status);if(calls===1)return response(200,{result:{}},'synthetic');if(calls===2)return response(202);return response(200,{result:{content:[{type:'text',text:JSON.stringify({currency:'JPY',products:[]})}]}})};
 return ()=>calls;
}
try{
 let count=mock(0),r=await getDailyFanatical(ids);assert.equal(r.ok,true);assert.deepEqual(r.diagnostic,{stage:'complete',expectedBatches:2,completedBatches:2,reason:null});assert.equal(count(),4);
 count=mock(1);r=await getDailyFanatical(ids);assert.equal(r.ok,false);assert.deepEqual(r.diagnostic,{stage:'session',expectedBatches:2,completedBatches:0,reason:'fanatical_mcp_http_429'});assert.equal(count(),1);
 count=mock(4);r=await getDailyFanatical(ids);assert.equal(r.ok,false);assert.deepEqual(r.products,{});assert.deepEqual(r.diagnostic,{stage:'products',expectedBatches:2,completedBatches:1,reason:'fanatical_mcp_http_429'});assert.equal(count(),4);
 globalThis.fetch=async()=>{throw Error('sensitive fixture message')};r=await getDailyFanatical(ids);assert.equal(r.diagnostic.reason,'fanatical_transport_or_protocol');assert.ok(!JSON.stringify(r).includes('sensitive'));
 console.log('SALE_A55_DIAGNOSTIC PASS success=1 session429=1 batch429=1 sanitized=1 no_retry=1');
}finally{globalThis.fetch=original}
