migrate(app=>{
  const codes=['A','B','C','V','D','E','F','G'],school=app.findCollectionByNameOrId('daycares');let changed=false;
  for(const name of ['sub_option_names','sub_enabled_codes'])if(!school.fields.getByName(name)){school.fields.add(new JSONField({name,maxSize:2000}));changed=true;}
  for(const code of codes.slice(4)){const name='sub_'+code.toLowerCase()+'_label';if(!school.fields.getByName(name)){school.fields.add(new TextField({name,max:100}));changed=true;}}
  if(changed)app.save(school);
  const subs=app.findCollectionByNameOrId('substitutions'),field=subs.fields.getByName('code');if(codes.some(code=>!Array.from(field.values).includes(code))){field.values=codes;app.save(subs);}
},_app=>{/* Keep configured options and existing assignments. */});
