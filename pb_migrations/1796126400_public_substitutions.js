migrate(app=>{
  const collection=app.findCollectionByNameOrId('daycares');
  if(collection.fields.getByName('public_substitutions_enabled'))return;
  collection.fields.add(new BoolField({name:'public_substitutions_enabled'}));app.save(collection);
  for(const school of app.findRecordsByFilter('daycares','public_slug = "lightbridge-bergenfield"','',0,0)){
    school.set('public_substitutions_enabled',true);app.save(school);
  }
},_app=>{/* Preserve the school visibility choices. */});
