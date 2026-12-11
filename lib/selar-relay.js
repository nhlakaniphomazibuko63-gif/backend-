'use strict';
const crypto=require('node:crypto');
function secureTokenMatches(supplied,expected){
 const a=Buffer.from(String(supplied||''),'utf8'),b=Buffer.from(String(expected||''),'utf8');
 return !!a.length&&a.length===b.length&&crypto.timingSafeEqual(a,b);
}
function normaliseZapierSale(body){
 const d=body?.data||body?.sale||body||{};
 const pick=(...values)=>values.find(v=>v!==undefined&&v!==null&&String(v).trim()!=='');
 const amountRaw=pick(d.amount,d.total,d.amount_paid,d.price,d.amountPaid,d.sale_amount);
 const amountText=String(amountRaw??'').replace(/[^0-9.,-]/g,'').replace(/,/g,'');
 const amount=Number(amountText);
 const currency=String(pick(d.currency,d.currency_code,d.currencyCode,'')||'').trim().toUpperCase();
 let slug=String(pick(d.product_slug,d.productSlug,d.product?.slug,d.product_link,d.productLink,d.product_url,d.productUrl,'')||'').trim();
 const linkMatch=slug.match(/(?:selar\.com\/|selar\.co\/)?([a-z0-9]{10})(?:[/?#]|$)/i);
 if(linkMatch)slug=linkMatch[1].toLowerCase();
 return {
  event:String(pick(body?.event,body?.event_name,body?.trigger,'selar.new_sale')||'').toLowerCase(),
  status:String(pick(d.status,d.payment_status,d.paymentStatus,body?.status,'paid')||'').toLowerCase(),
  orderId:String(pick(d.order_id,d.orderId,d.order?.id,d.transaction_id,d.transactionId,d.reference,d.id,'')||'').trim(),
  email:String(pick(d.buyer_email,d.customer_email,d.email,d.customer?.email,d.buyer?.email,'')||'').trim().toLowerCase(),
  productSlug:slug,
  amount,
  currency,
  rawProduct:String(pick(d.product_name,d.productName,d.product?.name,d.product,'')||'').trim()
 };
}
module.exports={secureTokenMatches,normaliseZapierSale};
