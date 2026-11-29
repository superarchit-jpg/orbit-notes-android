const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const ts=require('typescript');

const modules=new Map();
const native={};
function load(name){
 if(name in native)return native[name];
 if(!name.startsWith('./'))return require(name);
 if(modules.has(name))return modules.get(name);
 const source=fs.readFileSync(name+'.ts','utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 new Function('require','module','exports',js)(load,module,module.exports);
 modules.set(name,module.exports);
 return module.exports;
}

const root={id:'root',parentId:null,title:'alpha beta gamma delta epsilon zeta',body:'part1\tpart2',updatedAt:1,folderId:null};
const note={...root,id:'child',parentId:'root',title:'Child'};
const snapshot={notes:[root,note],folders:[],trash:[],focused:'child'};
const statements=[];
const applied=[];
let failPreferences=false;
let transactionFailed=false;
const database={
 execAsync:async()=>{},
 getFirstAsync:async()=>({user_version:3}),
 getAllAsync:async sql=>sql.startsWith('PRAGMA')?[{name:'label_ids'}]:[],
 runAsync:async(sql,...params)=>statements.push(['direct',sql,params]),
 withExclusiveTransactionAsync:async fn=>{
  const tx={
   getAllAsync:async()=>[],
   runAsync:async(sql,...params)=>{
    statements.push(['transaction',sql,params]);
    if(failPreferences&&sql.includes('map_preferences'))throw Error('Injected write failure');
   },
  };
  const start=statements.length;
  try{await fn(tx);applied.push(...statements.slice(start));}
  catch(e){transactionFailed=true;throw e;}
 },
};
native['expo-sqlite']={openDatabaseAsync:async()=>database};
native['expo-crypto']={
 getRandomBytes:crypto.randomBytes,randomUUID:crypto.randomUUID,CryptoDigestAlgorithm:{SHA256:'sha256'},
 digestStringAsync:async(algorithm,value)=>crypto.createHash(algorithm).update(value).digest('hex'),
};
const secure=new Map();
let nativeBiometry=true;
let biometricKeyReads=0;
let biometricKeyWrites=0;
let refuseKeyUnlock=false;
const secureName=(key,options)=>options?.keychainService?options.keychainService+':'+key:key;
native['expo-secure-store']={
 canUseBiometricAuthentication:()=>nativeBiometry,
 getItemAsync:async(key,options)=>{
  if(options?.requireAuthentication){
   biometricKeyReads++;
   if(refuseKeyUnlock)throw Error('Authentication cancelled');
  }
  return secure.get(secureName(key,options))??null;
 },
 setItemAsync:async(key,value,options)=>{
  if(options?.requireAuthentication)biometricKeyWrites++;
  secure.set(secureName(key,options),value);
 },
 deleteItemAsync:async(key,options)=>secure.delete(secureName(key,options)),
};
let prompts=0;
let biometricResponse=async()=>({success:true});
native['expo-local-authentication']={authenticateAsync:async()=>{prompts++;return biometricResponse();}};
const pages=[];
native['expo-print']={printToFileAsync:async({html})=>{pages.push(html);return {uri:'fixture.pdf'};}};
const removed=[];
let filesWritten=0;
const backupFiles=new Map();
let chosenBackupUri;
native['expo-file-system/legacy']={
 cacheDirectory:'file:///cache/',EncodingType:{Base64:'base64',UTF8:'utf8'},
 StorageAccessFramework:{
  requestDirectoryPermissionsAsync:async()=>({granted:true,directoryUri:'content://picked'}),
  createFileAsync:async(_dir,name)=>'content://picked/'+name,
 },
 getInfoAsync:async uri=>({exists:backupFiles.has(uri),size:backupFiles.get(uri)?.length}),
 readAsStringAsync:async uri=>backupFiles.get(uri)??'UEQ=',
 writeAsStringAsync:async(uri,content)=>{
  if(uri.endsWith('.orbitbackup')){
   backupFiles.set(uri,Buffer.from(content,'base64').toString('utf8'));
   return;
  }
  if(++filesWritten===2)throw Error('Disk full');
 },
 deleteAsync:async uri=>removed.push(uri),
};
native['expo-document-picker']={getDocumentAsync:async()=>({canceled:false,assets:[{uri:chosenBackupUri,name:'Fixture.orbitbackup'}]})};

async function main(){
 const {placeMenu}=load('./orbitMenuPlacement');
 const frame={x:0,y:0,width:320,height:720};
 const bounds={height:720,top:32,bottom:24};
 const menu={width:220,height:300,preferAbove:false};
 assert.deepEqual(placeMenu({x:260,y:50,width:48,height:48},frame,bounds,menu),{left:88,top:102});
 assert.deepEqual(placeMenu({x:286,y:630,width:48,height:48},frame,bounds,menu),{left:92,top:326});
 assert.deepEqual(placeMenu({x:10,y:45,width:48,height:48},frame,bounds,menu),{left:8,top:97});

 const store=load('./storage');
 assert.throws(()=>store.assertSnapshot({...snapshot,trash:[{id:'b',deletedAt:2,notes:[]}]}),/Deleted entry/);
 assert.throws(()=>store.assertSnapshot({...snapshot,mapPreferences:{offsets:{child:'invalid'}}}),/Invalid map preferences/);
 assert.throws(()=>store.assertSnapshot({...snapshot,notes:[root,{...note,parentId:'child'}]}),/Circular/);
 const prefs=store.normalizeMapPreferences({theme:'dark'});
 assert.equal(prefs.themeMode,'dark');
 await store.saveSnapshot({...snapshot,mapPreferences:prefs});
 assert.ok(applied.some(([,sql])=>sql.includes('INSERT INTO notes')));
 assert.ok(applied.some(([scope,sql])=>scope==='transaction'&&sql.includes('map_preferences')));
 failPreferences=true;
 const successfulWrites=applied.length;
 await assert.rejects(store.saveSnapshot({...snapshot,mapPreferences:prefs}),/Injected write failure/);
 assert.equal(transactionFailed,true);
 assert.equal(applied.length,successfulWrites);
 await store.saveFocusedNote('child');
 assert.match(statements.at(-1)[1],/^UPDATE metadata/);

 const lock=load('./appLock');
 await lock.setPin('123456','pin');
 const attempts=await Promise.all(Array.from({length:7},()=>lock.verifyCredential('invalid')));
 assert.equal(attempts.filter(x=>x.alreadyBlocked).length,2);
 assert.deepEqual(attempts.slice(0,4).map(x=>x.attempts),[1,2,3,4]);
 assert.ok(attempts[4].blockedUntil>Date.now());

 assert.equal(await lock.authenticateBiometric(),false);
 assert.equal(prompts,0,'A blocked user should never see the Android prompt');
 const lockTime=Date.now;
 Date.now=()=>attempts[4].blockedUntil;
 try{
  assert.equal(await lock.authenticateBiometric(),true);
  assert.equal(prompts,1);
  let completePrompt;
  let notifyPrompt;
  const opened=new Promise(resolve=>{notifyPrompt=resolve;});
  biometricResponse=()=>new Promise(resolve=>{completePrompt=resolve;notifyPrompt();});
  const biometric=lock.authenticateBiometric();
  await opened;
  for(let i=0;i<5;i++)await lock.verifyCredential('invalid');
  completePrompt({success:true});
  assert.equal(await biometric,false,'A prompt already open must respect a newly started timeout');
 }finally{Date.now=lockTime;}

 const backup=load('./backup');
 const encrypted=backup.encryptSnapshot({...snapshot,mapPreferences:prefs},'example password');
 assert.deepEqual(backup.decryptSnapshot(encrypted,'example password'),{...snapshot,mapPreferences:prefs});
 assert.throws(()=>backup.encryptSnapshot({...snapshot,notes:[{...root,body:'x'.repeat(30*1024*1024)},note]},'example password'),/too large/);
 const short=backup.encryptSnapshot(snapshot,'short6');
 assert.deepEqual(backup.decryptSnapshot(short,'short6'),snapshot);
 assert.throws(()=>backup.encryptSnapshot(snapshot,'short'),/6 characters/);
 assert.throws(()=>backup.decryptSnapshot(encrypted,'short6'),/Incorrect password/);
 // Independently encode a build-26 file to verify compatibility with its stored format.
 const oldSalt=Buffer.alloc(16,11),oldNonce=Buffer.alloc(12,17);
 const oldPassword='long build 26 password';
 const oldKey=crypto.pbkdf2Sync(oldPassword,oldSalt,210_000,32,'sha256');
 const oldCipher=crypto.createCipheriv('aes-256-gcm',oldKey,oldNonce);
 const oldCiphertext=Buffer.concat([oldCipher.update(JSON.stringify(snapshot)),oldCipher.final(),oldCipher.getAuthTag()]);
 const oldFile=JSON.stringify({format:'orbit-notes-encrypted-backup',version:1,kdf:'pbkdf2-sha256',iterations:210_000,
  salt:oldSalt.toString('base64'),nonce:oldNonce.toString('base64'),ciphertext:oldCiphertext.toString('base64')});
 chosenBackupUri='file:///cache/portable.orbitbackup';
 backupFiles.set(chosenBackupUri,oldFile);
 assert.equal((await backup.selectBackupFile()).protection,'password');
 assert.deepEqual(await backup.decryptSelectedBackup(chosenBackupUri,oldPassword),snapshot);
 assert.equal(biometricKeyReads,0,'Portable backups must open without a biometric prompt');

 assert.equal(await backup.saveEncryptedBackup(snapshot,'','biometric'),true);
 assert.equal(biometricKeyWrites,1,'The initial backup key must be stored with Android biometric authentication');
 chosenBackupUri=[...backupFiles.keys()].find(uri=>uri.startsWith('content://picked/'));
 const protectedFile=await backup.selectBackupFile();
 assert.equal(protectedFile.protection,'biometric');
 assert.equal(protectedFile.keyAvailable,true);
 await assert.rejects(backup.decryptSelectedBackup(chosenBackupUri,'ignored','password'),/protection changed/);
 assert.deepEqual(await backup.decryptSelectedBackup(chosenBackupUri,'','biometric'),snapshot);
 assert.equal(biometricKeyReads,2,'Restoring a biometric backup must authenticate its key');
 refuseKeyUnlock=true;
 await assert.rejects(backup.decryptSelectedBackup(chosenBackupUri,'','biometric'),/Authentication cancelled/);
 refuseKeyUnlock=false;
 assert.equal(await backup.saveEncryptedBackup(snapshot,'','biometric'),true);
 assert.equal(biometricKeyWrites,1,'Multiple backups must continue to use the installation key');
 nativeBiometry=false;
 assert.equal((await backup.selectBackupFile()).keyAvailable,false);
 await assert.rejects(backup.decryptSelectedBackup(chosenBackupUri,'','biometric'),backup.BackupKeyUnavailable);
 nativeBiometry=true;
 const oldBiometricContent=backupFiles.get(chosenBackupUri);
 const oldBiometricUri='file:///cache/previous-biometric.orbitbackup';
 backupFiles.set(oldBiometricUri,oldBiometricContent);
 for(const name of secure.keys())if(name.includes(':orbit.backup.biometric.key.value'))secure.delete(name);
 await assert.rejects(backup.decryptSelectedBackup(oldBiometricUri,'','biometric'),backup.BackupKeyUnavailable);
 assert.equal(await backup.saveEncryptedBackup(snapshot,'','biometric'),true);
 await assert.rejects(backup.decryptSelectedBackup(oldBiometricUri,'','biometric'),backup.BackupKeyUnavailable);
 for(const name of secure.keys())if(name.includes('orbit.backup.biometric.'))secure.delete(name);
 assert.equal((await backup.selectBackupFile()).keyAvailable,false);
 await assert.rejects(backup.decryptSelectedBackup(chosenBackupUri,'','biometric'),backup.BackupKeyUnavailable);
 await backup.discardBackupFile('file:///cache/selected');
 await backup.discardBackupFile('content://user/original');
 assert.deepEqual(removed,['file:///cache/selected']);

 const exporter=load('./export');
 await exporter.exportMultipleMapsPDF([root,note],snapshot.notes);
 assert.equal((pages[0].match(/class="page"/g)||[]).length,2);
 assert.deepEqual([...pages[0].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m=>m[1]),
  ['alpha beta gamma','delta epsilon','zeta','Child','Child']);
 assert.ok(pages[0].includes('part1 part2'));
 const result=await load('./localSave').saveMultiplePDFsToAndroid([
  {name:'One',uri:'one'},{name:'Two',uri:'two'},{name:'Three',uri:'three'},
 ]);
 assert.deepEqual(result.saved,['One.pdf']);
 assert.equal(result.failed.name,'Two.pdf');
 assert.equal(removed.at(-1),'content://picked/Two.pdf');

 const source=fs.readFileSync('RichNoteEditor.tsx','utf8');
 const serializer=source.slice(source.indexOf('function inline(node)'),source.indexOf('function serialize()')).replace(/\\\\n/g,'\\n');
 const block=new Function(serializer+'\nreturn block;')();
 const text=nodeValue=>({nodeType:3,nodeValue});
 const element=(tagName,...childNodes)=>({nodeType:1,tagName,childNodes,children:childNodes.filter(n=>n.nodeType===1),getAttribute:()=>null,hasAttribute:()=>false});
 const lines=block(element('UL',element('LI',text('Parent'),element('UL',element('LI',element('B',text('Child')))))));
 assert.deepEqual(lines,['• Parent','  • **Child**']);
 assert.deepEqual(block(element('B',text('Bold'))),['**Bold**']);
 assert.deepEqual(block(element('B',text('Before'),element('BR'),element('BR'),text('After'))),['**Before**\n\n**After**']);
 assert.deepEqual(block(element('B',element('BR'))),['']);
 assert.equal(load('./richTextMarkup').markupToHtml(lines.join('\n')),'<ul><li>Parent<ul><li><strong>Child</strong></li></ul></li></ul>');
 console.log('PASS: atomic restore, password and biometric backup validation, concurrent verification, PDF export and rich editor serialization');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
