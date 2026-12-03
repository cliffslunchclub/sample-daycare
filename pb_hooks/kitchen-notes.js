const id='clckitchennotes';
function authorized(actor){return Boolean(actor&&actor.getBool('active')&&actor.getString('role')==='clc_admin');}
function ensure(app){
  app.runInTransaction(tx=>{
    let collection,changed=false;try{collection=tx.findCollectionByNameOrId('kitchen_notes');}catch(_){collection=new Collection({type:'base',name:'kitchen_notes'});changed=true;}
    const rule='@request.auth.active = true && @request.auth.role = "clc_admin"';
    for(const key of ['listRule','viewRule'])if(collection[key]!==rule){collection[key]=rule;changed=true;}
    for(const key of ['createRule','updateRule','deleteRule'])if(collection[key]!==null){collection[key]=null;changed=true;}
    for(const [name,field]of [['body',new TextField({name:'body',max:50000})],['revision',new NumberField({name:'revision',min:0,onlyInt:true})],['saved_at',new TextField({name:'saved_at',max:30})],['saved_by',new TextField({name:'saved_by',max:255})]]){
      if(!collection.fields.getByName(name)){collection.fields.add(field);changed=true;}
    }
    if(changed)tx.save(collection);
  });
}
function view(row){return row?{body:row.getString('body'),revision:row.getInt('revision'),saved_at:row.getString('saved_at'),saved_by:row.getString('saved_by')}:{body:'',revision:0,saved_at:'',saved_by:''};}
function run(app,actor,method,body={}){
  if(!authorized(actor))return {status:403,data:{message:'CLC admin access is required.'}};
  if(!['GET','POST'].includes(method))return {status:405,data:{message:'Method not allowed.'}};
  if(method==='POST'&&(typeof body.body!=='string'||body.body.length>50000||!Number.isSafeInteger(body.revision)||body.revision<0))return {status:400,data:{message:'Enter notes of up to 50,000 characters and load the current version before saving.'}};
  ensure(app);let result;
  app.runInTransaction(tx=>{
    const rows=tx.findRecordsByFilter('kitchen_notes','id = {:id}','',1,0,{id}),row=rows[0]||null,current=view(row);
    if(method==='GET'){result={status:200,data:current};return;}
    if(body.revision!==current.revision){result={status:409,data:{message:'Another administrator saved newer notes. Your edits are still here. Copy any changes you need, then load the latest notes.'}};return;}
    const note=row||new Record(tx.findCollectionByNameOrId('kitchen_notes'));
    if(!row)note.set('id',id);
    note.set('body',body.body);note.set('revision',current.revision+1);note.set('saved_at',new Date().toISOString());note.set('saved_by',actor.getString('display_name')||actor.getString('email')||'CLC Administrator');
    tx.save(note);result={status:200,data:view(note)};
  });
  return result;
}
module.exports={authorized,ensure,view,run};
