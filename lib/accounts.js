import crypto from 'node:crypto';
import {promisify} from 'node:util';

const scrypt=promisify(crypto.scrypt);
const SALT_BYTES=16,HASH_BYTES=64,N=16384,MAXMEM=32*1024*1024;
const normalizeUsername=username=>username.trim().normalize('NFKC').toLocaleLowerCase('en-US');

export function validateUsername(value){
 if(typeof value!=='string')throw Error('اكتب اسم مستخدم من 3 إلى 32 حرفًا أو رقمًا.');
 const username=normalizeUsername(value);
 if(username.length<3||username.length>32||! /^[\p{L}\p{N}_.-]+$/u.test(username))throw Error('اسم المستخدم يقبل 3–32 حرفًا أو رقمًا، مع . _ - فقط.');
 return username;
}

export function validatePassword(value){
 if(typeof value!=='string'||value.length<10||value.length>128)throw Error('كلمة المرور لازم تكون من 10 إلى 128 حرفًا.');
 return value;
}

export async function createAccount(username,password){
 username=validateUsername(username);password=validatePassword(password);
 const salt=crypto.randomBytes(SALT_BYTES),hash=await scrypt(password,salt,HASH_BYTES,{N,r:8,p:1,maxmem:MAXMEM});
 return {id:crypto.randomUUID(),username,salt:salt.toString('hex'),hash:hash.toString('hex'),createdAt:new Date().toISOString()};
}

export async function verifyAccount(account,password){
 if(typeof password!=='string'||password.length>128)return false;
 const salt=Buffer.from(account?.salt||'00112233445566778899aabbccddeeff','hex');
 const expected=account&&/^[a-f0-9]{128}$/i.test(account.hash||'')?Buffer.from(account.hash,'hex'):Buffer.alloc(HASH_BYTES);
 const actual=await scrypt(password||' ',salt,HASH_BYTES,{N,r:8,p:1,maxmem:MAXMEM});
 return crypto.timingSafeEqual(actual,expected)&&Boolean(account);
}

export function findAccount(accounts,username){
 let normalized;try{normalized=validateUsername(username)}catch{return null}
 return accounts.find(account=>account.username===normalized)||null;
}
