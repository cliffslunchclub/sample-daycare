routerAdd('GET','/api/kitchen-notes',e=>{
  e.response.header().set('Cache-Control','no-store');
  try{const result=require(__hooks+'/kitchen-notes.js').run(e.app,e.auth,'GET');return e.json(result.status,result.data);}
  catch(_){return e.json(500,{message:'Kitchen notes could not be loaded. Please try again.'});}
});
routerAdd('POST','/api/kitchen-notes',e=>{
  e.response.header().set('Cache-Control','no-store');
  try{const result=require(__hooks+'/kitchen-notes.js').run(e.app,e.auth,'POST',e.requestInfo().body||{});return e.json(result.status,result.data);}
  catch(_){return e.json(500,{message:'Kitchen notes could not be saved. Your edits are still here. Please try again.'});}
});
