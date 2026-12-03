migrate(app=>{
  let collection;try{collection=app.findCollectionByNameOrId('kitchen_notes');}catch(_){collection=new Collection({type:'base',name:'kitchen_notes'});}
  const rule='@request.auth.active = true && @request.auth.role = "clc_admin"';collection.listRule=rule;collection.viewRule=rule;
  collection.createRule=null;collection.updateRule=null;collection.deleteRule=null;
  for(const [name,field]of [['body',new TextField({name:'body',max:50000})],['revision',new NumberField({name:'revision',min:0,onlyInt:true})],['saved_at',new TextField({name:'saved_at',max:30})],['saved_by',new TextField({name:'saved_by',max:255})]])if(!collection.fields.getByName(name))collection.fields.add(field);
  app.save(collection);
},_app=>{/* Preserve the shared notes. */});
