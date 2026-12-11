'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const businesses=fs.readFileSync(path.join(root,'src/routes/businesses.js'),'utf8');
const search=fs.readFileSync(path.join(root,'src/routes/search.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

test('business photo upload route is owner-gated and persists photos on the business document',()=>{
 assert.match(businesses,/router\.post\('\/:id\/photos'/);
 assert.match(businesses,/await own\(req,req\.params\.id\)/);
 assert.match(businesses,/tx\.update\(ref,\{photos,updatedAt:stamp\(\)\}\)/);
 assert.match(businesses,/res\.status\(201\)\.json\(\{ok:true,photo,photos\}\)/);
});
test('business like toggle persists a per-user edge and a server-side count',()=>{
 assert.match(businesses,/router\.post\('\/:id\/like'/);
 assert.match(businesses,/collection\('likes'\)\.doc\(owner\(req\)\)/);
 assert.match(businesses,/likesCount:count,likeCount:count/);
});
test('business detail returns per-viewer follow/like state, owner details, photos and review authors',()=>{
 assert.match(businesses,/interactionState\(ref,viewer,raw\)/);
 assert.match(businesses,/following:follow\.exists/);
 assert.match(businesses,/liked:like\.exists/);
 assert.match(businesses,/authorName:x\.authorName\|\|profile\.name/);
 assert.match(businesses,/photos,products/);
});
test('business delete route retains server-side owner enforcement',()=>{
 assert.match(businesses,/router\.delete\('\/:id'/);
 assert.match(businesses,/const \{ref\}=await own\(req,req\.params\.id\);await ref\.delete\(\)/);
});
test('search history is stored per authenticated account and can be deleted',()=>{
 assert.match(search,/router\.get\('\/history'/);
 assert.match(search,/router\.post\('\/history'/);
 assert.match(search,/router\.delete\('\/history\/:id'/);
 assert.match(search,/collection\('searchHistory'\)/);
});
test('frontend uses authenticated backend routes and exposes one shared Business Inside entry point',()=>{
 assert.match(html,/window\.openBusinessDetails=openBusinessDetails/);
 assert.match(html,/\/api\/businesses\/['"]?\+encodeURIComponent\(id\)\+['"]?\/photos/);
 assert.match(html,/\/api\/businesses\/['"]?\+encodeURIComponent\(id\)\+['"]?\/like/);
 assert.match(html,/\/api\/search\/history/);
 assert.doesNotMatch(html,/nt_reels_search_history|nt_heart_|nt_reviews_|data-nt-business-delete/);
});
