/** Encrypted, user-controlled Android backup. No network or sharing APIs. */
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import {gcm} from '@noble/ciphers/aes';
import {pbkdf2} from '@noble/hashes/pbkdf2';
import {sha256} from '@noble/hashes/sha256';
import {utf8ToBytes,bytesToUtf8} from '@noble/hashes/utils';
import {fromByteArray,toByteArray} from 'base64-js';
import type {LocalSnapshot} from './storage';
import {assertSnapshot} from './storage';

const ITERATIONS=210_000;
const MIME='application/octet-stream';
const MAX_BYTES=30*1024*1024;
const FORMAT='orbit-notes-encrypted-backup';
const KEY_ID='orbit.backup.biometric.key.id';
const KEY_VALUE='orbit.backup.biometric.key.value';
const KEY_ID_PATTERN=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const BACKUP_PASSWORD_MIN=6;
export type BackupProtection='password'|'biometric';
export type BackupFile={uri:string;name:string;protection:BackupProtection;keyAvailable:boolean};
type CommonEnvelope={format:typeof FORMAT;nonce:string;ciphertext:string};
type PasswordEnvelope=CommonEnvelope&{version:1;kdf:'pbkdf2-sha256';iterations:number;salt:string};
type BiometricEnvelope=CommonEnvelope&{version:2;protection:'biometric';keyId:string};
type Envelope=PasswordEnvelope|BiometricEnvelope;

export class BackupKeyUnavailable extends Error {
  constructor(){super('Restore this backup on the original device and app installation while its secure key is available.');}
}
export function canUseBiometricBackup(){
  return SecureStore.canUseBiometricAuthentication();
}
type BiometricKey={id:string;secret:string};
function keyOptions(authenticationPrompt:string):SecureStore.SecureStoreOptions{
  return {requireAuthentication:true,keychainService:'orbit.backup.biometric.v1',authenticationPrompt};
}
async function readBiometricKey(authenticationPrompt:string):Promise<BiometricKey|null>{
  const value=await SecureStore.getItemAsync(KEY_VALUE,keyOptions(authenticationPrompt));
  if(!value)return null;
  const key:BiometricKey=JSON.parse(value);
  if(!KEY_ID_PATTERN.test(key?.id)||typeof key.secret!=='string')throw new BackupKeyUnavailable();
  return key;
}
function derive(password:string,salt:Uint8Array,iterations:number){
  return pbkdf2(sha256,utf8ToBytes(password),salt,{c:iterations,dkLen:32});
}
function snapshotBytes(snapshot:LocalSnapshot){
  assertSnapshot(snapshot);
  const bytes=utf8ToBytes(JSON.stringify(snapshot));
  if(bytes.length+16>MAX_BYTES)throw new Error('Backup is too large');
  return bytes;
}
function parseEnvelope(content:string):Envelope{
  if(content.length>MAX_BYTES*2)throw new Error('Backup is too large');
  let e:Envelope;
  try{e=JSON.parse(content);}catch{throw new Error('Invalid backup file');}
  if(e?.format!==FORMAT||typeof e.nonce!=='string'||typeof e.ciphertext!=='string')
    throw new Error('Unsupported or invalid backup');
  if(e.version===1&&e.kdf==='pbkdf2-sha256'&&e.iterations===ITERATIONS&&typeof e.salt==='string')return e;
  if(e.version===2&&e.protection==='biometric'&&typeof e.keyId==='string'&&KEY_ID_PATTERN.test(e.keyId))return e;
  throw new Error('Unsupported or invalid backup');
}
function openEnvelope(e:Envelope,key:Uint8Array):LocalSnapshot{
  const nonce=toByteArray(e.nonce),ciphertext=toByteArray(e.ciphertext);
  if(nonce.length!==12||ciphertext.length<16||ciphertext.length>MAX_BYTES)throw new Error('Invalid backup size or parameters');
  let raw:Uint8Array;
  try{
    raw=gcm(key,nonce,e.version===2?utf8ToBytes(e.keyId):undefined).decrypt(ciphertext);
  }catch{
    throw new Error(e.version===1?'Incorrect password or damaged backup':'This backup is damaged or uses another key');
  }
  const snapshot=JSON.parse(bytesToUtf8(raw)) as LocalSnapshot;
  assertSnapshot(snapshot);
  return snapshot;
}
function openPasswordEnvelope(e:PasswordEnvelope,password:string){
  const salt=toByteArray(e.salt);
  if(salt.length!==16)throw new Error('Invalid backup size or parameters');
  const key=derive(password,salt,e.iterations);
  try{return openEnvelope(e,key);}finally{key.fill(0);}
}
export function encryptSnapshot(snapshot:LocalSnapshot,password:string):string{
  if(Array.from(password).length<BACKUP_PASSWORD_MIN)
    throw new Error('Use at least 6 characters for the backup password');
  const bytes=snapshotBytes(snapshot);
  const salt=Crypto.getRandomBytes(16),nonce=Crypto.getRandomBytes(12),key=derive(password,salt,ITERATIONS);
  try{
    const e:PasswordEnvelope={format:FORMAT,version:1,kdf:'pbkdf2-sha256',iterations:ITERATIONS,salt:fromByteArray(salt),nonce:fromByteArray(nonce),ciphertext:fromByteArray(gcm(key,nonce).encrypt(bytes))};
    return JSON.stringify(e);
  }finally{key.fill(0);}
}
export function decryptSnapshot(content:string,password:string):LocalSnapshot{
  const e=parseEnvelope(content);
  if(e.version!==1)throw new Error('This backup requires biometrics');
  return openPasswordEnvelope(e,password);
}

async function createBiometricEnvelope(snapshot:LocalSnapshot):Promise<string>{
  if(!canUseBiometricBackup())throw new Error('Set up strong biometrics in Android settings or use a password backup');
  const bytes=snapshotBytes(snapshot);
  const prompt='Protect this Orbit Notes backup';
  let stored=await readBiometricKey(prompt);
  if(!stored){
    const secret=Crypto.getRandomBytes(32);
    try{stored={id:Crypto.randomUUID(),secret:fromByteArray(secret)};}finally{secret.fill(0);}
    // Android requires biometric authentication to store or read this key.
    await SecureStore.setItemAsync(KEY_VALUE,JSON.stringify(stored),keyOptions(prompt));
  }
  const {id,secret}=stored;
  if(id!==await SecureStore.getItemAsync(KEY_ID))await SecureStore.setItemAsync(KEY_ID,id);
  const key=toByteArray(secret);
  try{
    const nonce=Crypto.getRandomBytes(12);
    const e:BiometricEnvelope={format:FORMAT,version:2,protection:'biometric',keyId:id,nonce:fromByteArray(nonce),
      ciphertext:fromByteArray(gcm(key,nonce,utf8ToBytes(id)).encrypt(bytes))};
    return JSON.stringify(e);
  }finally{key.fill(0);}
}
export async function saveEncryptedBackup(snapshot:LocalSnapshot,password:string,protection:BackupProtection='password'):Promise<boolean>{
  const content=protection==='biometric'?await createBiometricEnvelope(snapshot):encryptSnapshot(snapshot,password);
  const permission=await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if(!permission.granted)return false;
  const filename=`Orbit-Notes-${new Date().toISOString().slice(0,10)}.orbitbackup`;
  const uri=await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri,filename,MIME);
  try{
    await FileSystem.writeAsStringAsync(uri,fromByteArray(utf8ToBytes(content)),{encoding:FileSystem.EncodingType.Base64});
    return true;
  }catch(error){
    await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});
    throw error;
  }
}
export async function selectBackupFile():Promise<BackupFile|null>{
  const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:true,multiple:false});
  if(result.canceled)return null;
  const asset=result.assets[0];
  if(!asset?.uri)throw new Error('No backup selected');
  try{
    const e=await readEnvelope(asset.uri);
    return {
      uri:asset.uri,name:asset.name||'Selected backup',
      protection:e.version===1?'password':'biometric',
      keyAvailable:e.version===1||(canUseBiometricBackup()&&e.keyId===await SecureStore.getItemAsync(KEY_ID))
    };
  }catch(error){
    await discardBackupFile(asset.uri);
    throw error;
  }
}
async function readEnvelope(uri:string){
  const info=await FileSystem.getInfoAsync(uri);
  if(!info.exists)throw new Error('Backup file unavailable');
  if(typeof info.size==='number'&&info.size>MAX_BYTES*2)throw new Error('Backup file too large');
  return parseEnvelope(await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.UTF8}));
}

export async function discardBackupFile(uri:string){
  // The picker normally returns a cache copy. Never delete an original document.
  if(FileSystem.cacheDirectory&&uri.startsWith(FileSystem.cacheDirectory)){
    await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});
  }
}

export async function decryptSelectedBackup(uri:string,password:string,protection:BackupProtection='password'):Promise<LocalSnapshot>{
  const e=await readEnvelope(uri);
  if(e.version===1&&protection==='password')return openPasswordEnvelope(e,password);
  if(e.version!==2||protection!=='biometric')throw new Error('The backup protection changed. Select the file again.');
  if(!canUseBiometricBackup()||e.keyId!==await SecureStore.getItemAsync(KEY_ID))throw new BackupKeyUnavailable();
  const stored=await readBiometricKey('Unlock this Orbit Notes backup');
  if(!stored||stored.id!==e.keyId)throw new BackupKeyUnavailable();
  const key=toByteArray(stored.secret);
  try{return openEnvelope(e,key);}finally{key.fill(0);}
}
