'use strict';
const THIRTY_DAYS_MS=30*86400000;

function toMillis(value){
 if(!value)return 0;
 if(value instanceof Date)return value.getTime();
 if(typeof value.toMillis==='function')return value.toMillis();
 if(typeof value.toDate==='function')return value.toDate().getTime();
 const parsed=Date.parse(value);
 return Number.isFinite(parsed)?parsed:0;
}
function rentActive(business,now=Date.now()){return toMillis(business?.rentExpiresAt)>now;}
function trialActive(business,now=Date.now()){return toMillis(business?.trialExpiresAt)>now;}
function businessLive(business,now=Date.now()){return rentActive(business,now)||trialActive(business,now);}
function daysLeft(expiry,now=Date.now()){const ms=toMillis(expiry)-now;return ms>0?Math.max(1,Math.ceil(ms/86400000)):0;}
function listingRank(business,now=Date.now()){if(rentActive(business,now))return 0;if(trialActive(business,now))return 1;return 2;}
function trialWindow(billing={},now=Date.now()){const expiry=toMillis(billing.trialExpiresAt),started=toMillis(billing.trialStartedAt);if(expiry>now)return {blocked:false,startedAt:started||now,expiresAt:expiry,reused:true};if(expiry>0){if(billing.unlocked===true)return {blocked:false,startedAt:0,expiresAt:0,reused:false,expired:true};return {blocked:true,startedAt:started,expiresAt:expiry,reused:false,expired:true};}return {blocked:false,startedAt:now,expiresAt:now+THIRTY_DAYS_MS,reused:false,expired:false};}
function rentExpiryFromPayment(paymentConfirmedAt=Date.now()){return Number(paymentConfirmedAt)+THIRTY_DAYS_MS;}
module.exports={toMillis,rentActive,trialActive,businessLive,daysLeft,listingRank,trialWindow,rentExpiryFromPayment,THIRTY_DAYS_MS};
