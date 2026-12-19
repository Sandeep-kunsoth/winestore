import { test as base, expect, Page } from '../../frontend/node_modules/@playwright/test';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp,readdir,unlink,rmdir,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { once } from 'node:events';

const requireBackend=createRequire(resolve(__dirname,'../../backend/package.json'));
const built=resolve(__dirname,'../../frontend/dist/winestore/browser');
const hosting=requireBackend('../frontend/vercel.json') as { headers:{source:string;headers:{key:string;value:string}[]}[] };
export const fixtureState='Fictional Browser Territory';
export const customerEmail='browser-customer@example.test';
export const adminEmail='browser-admin@example.test';
type Fixture={url:string;adminPassword:string;customerPassword:string;foreignTicket:string;productId:string;addressId:string;mailCode:(email:string)=>Promise<string>; sandbox:(enabled:boolean)=>void; resetRateLimits:()=>void; useDemoCatalog:()=>Promise<void>};
const storefrontModels=['Category','Subcategory','Brand','Product','Inventory','Banner','StateRegulation'];
let storefrontSnapshot:string|undefined;

export const test=base.extend<{fixtures:Fixture}>({
  fixtures:[async ({page},use) => {
    const database='winestore_test_db';
    const suffix='_phase8_'+randomBytes(7).toString('hex');
    const adminPassword='FixtureAdmin1!'+randomBytes(12).toString('hex');
    const customerPassword='FixtureUser1!'+randomBytes(12).toString('hex');
    const temp=await mkdtemp(join(tmpdir(),'winestore-browser-'));
    const mongoose=requireBackend('mongoose');
    const bcrypt=requireBackend('bcryptjs');
    const express=requireBackend('express');
    const server=createServer();
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const bound=server.address();
    if(!bound || typeof bound==='string')throw new Error('Expected a local browser-test port.');
    const url='http://127.0.0.1:'+bound.port;
    Object.assign(process.env,{NODE_ENV:'test',FRONTEND_URL:url,DEMO_CHECKOUT_ENABLED:'false',AI_ENABLED:'false',IMAGE_STORAGE:'local',
      JWT_ACCESS_SECRET:randomBytes(64).toString('hex'),JWT_REFRESH_SECRET:randomBytes(64).toString('hex'),
      ADMIN_EMAIL:adminEmail,ADMIN_PASSWORD:adminPassword,DEV_MAIL_DIRECTORY:temp,TEST_PRODUCT_UPLOAD_DIRECTORY:temp,TEST_BANNER_UPLOAD_DIRECTORY:temp,
    });
    delete process.env['SMTP_HOST'];
    // Clear cached models only inside this Playwright worker, before setting the per-test namespace.
    const backendRoot=resolve(__dirname,'../../backend');
    const databaseRoot=resolve(__dirname,'../../database');
    for(const filename of Object.keys(requireBackend.cache)){
      if((filename.startsWith(backendRoot+'\\') || filename.startsWith(backendRoot+'/') || filename.startsWith(databaseRoot+'\\') || filename.startsWith(databaseRoot+'/')) &&
          !/[\\/]node_modules[\\/]/.test(filename))delete requireBackend.cache[filename];
    }
    mongoose.deleteModel(/.*/);
    mongoose.pluralize((name:string)=>name.toLowerCase()+suffix);
    const {models,ensureIndexes}=requireBackend('../database/indexes');
    const {User,Product,StateRegulation,SupportTicket,Address}=mongoose.models;
    const spa=express();
    const headers=hosting.headers.find(entry=>entry.source==='/(.*)')?.headers ?? [];
    spa.use((_request:unknown,response:{setHeader:(key:string,value:string)=>void},next:()=>void)=>{
      for(const {key,value} of headers)response.setHeader(key,value);
      next();
    });
    spa.use(express.static(built,{index:false}));
    spa.get(/.*/,(_req:unknown,res:{sendFile:(file:string)=>void})=>res.sendFile(join(built,'index.html')));
    let app=requireBackend('./app');
    server.on('request',(request,response)=>{
      if((request.url ?? '').startsWith('/api/') || (request.url ?? '').startsWith('/uploads/'))app(request,response);
      else spa(request,response);
    });
    try {
      await mongoose.connect('mongodb://127.0.0.1:27017/'+database,{dbName:database,serverSelectionTimeoutMS:5_000});
      if(mongoose.connection.name!==database)throw new Error('Incorrect test database.');
      const bson=mongoose.mongo.BSON.EJSON;
      if(storefrontSnapshot){
        await ensureIndexes();
        const saved=bson.parse(storefrontSnapshot);
        // Each test writes a new set of physical collections and provisions its own accounts.
        await Promise.all(storefrontModels.map(name=>mongoose.models[name].collection.insertMany(saved[name])));
        await requireBackend('./seeders/adminSeeder').seedAdministrator();
      }else{
        await requireBackend('./seeders/seed').seedAll();
        // Preserve old checkout identities, with the active hierarchy used by the catalog UI.
        await requireBackend('./seeders/categorySeeder').seedCategories();
        await requireBackend('./seeders/catalog').refreshLabels();
        const {Category,Subcategory}=mongoose.models;
        const obsolete=await Category.findOne({slug:'non-alcoholic'});
        obsolete.isActive=false;
        await obsolete.save();
        for(const sub of await Subcategory.find({slug:{$in:['juices','lemon-lime-drinks']}})){
          sub.isActive=false;
          await sub.save();
        }
        storefrontSnapshot=bson.stringify(Object.fromEntries(await Promise.all(storefrontModels.map(async name=>[
          name,await mongoose.models[name].collection.find({}).toArray(),
        ]))));
      }
      const passwordHash=await bcrypt.hash(customerPassword,10);
      const fields={fullName:'Fictional Browser Customer',mobileNumber:'+919876543210',state:fixtureState,dateOfBirth:'1990-01-01',emailVerified:true,termsAcceptedAt:new Date(),passwordHash};
      const [customer,other]=await User.create([{...fields,email:customerEmail},{...fields,email:'browser-other@example.test'}]);
      const ticket=await SupportTicket.create({customer:other._id,ticketNumber:'SUP-FOREIGN-FIXTURE',subject:'Private fixture ticket',message:'Private fixture content',category:'account'});
      const address=await Address.create({user:customer._id,recipientName:'Synthetic Browser Recipient',phoneNumber:'+919876543210',line1:'Fixture Street',
        city:'Fixture City',state:fixtureState,postalCode:'123456',addressType:'home',isDefault:true});
      await StateRegulation.create({state:fixtureState,verified:true,allowed:true,minimumAge:21,notes:'Fictional browser test fixture only.'});
      const product=await Product.findOne({classification:'non-alcoholic',isActive:true,sku:'DEMO-NAB-001'}) ??
        await Product.findOne({classification:'non-alcoholic',isActive:true});
      await use({url,adminPassword,customerPassword,foreignTicket:String(ticket._id),productId:String(product._id),addressId:String(address._id),
        useDemoCatalog:async()=>{
          const {products,brands}=await requireBackend('./seeders/catalogInput').loadDemoCatalog();
          const {syncImages,replacementIndex,archiveOld}=requireBackend('./seeders/catalog');
          const previous={products:{docs:await Product.find().lean()}};
          await requireBackend('./seeders/brandSeeder').seedBrands(brands);
          await requireBackend('./seeders/productSeeder').seedProducts(products);
          await syncImages(products,true);
          await replacementIndex(products);
          await archiveOld(previous);
        },
        sandbox:enabled=>{process.env['DEMO_CHECKOUT_ENABLED']=String(enabled);},
        resetRateLimits:()=>{delete requireBackend.cache[requireBackend.resolve('./app')];app=requireBackend('./app');},
        mailCode:async email=>{
          for(const name of await readdir(temp)){
            if(!name.endsWith('.json'))continue;
            const mail=JSON.parse(await readFile(join(temp,name),'utf8'));
            if(mail.to===email && typeof mail.text==='string'){
              const match=mail.text.match(/Code: ([a-f0-9]{64})/);
              if(match)return match[1];
            }
          }
          throw new Error('Verification mail was not written.');
        },
      });
    } finally {
      if(!page.isClosed()) {
        await page.waitForLoadState('networkidle',{timeout:3_000}).catch(()=>undefined);
        await page.close();
      }
      await new Promise<void>(resolveClose=>{
        server.close(()=>resolveClose());
        // A closed tab can leave an unfinished request on the test-only HTTP server.
        server.closeAllConnections();
      });
      if(mongoose.connection.name===database)for(const model of models){
        const name=model.collection.collectionName;
        if(!name.endsWith(suffix))throw new Error('Test cleanup target lacks the current suffix.');
        await mongoose.connection.dropCollection(name).catch((error:{codeName?:string})=>{if(error.codeName!=='NamespaceNotFound')throw error;});
      }
      await mongoose.disconnect();
      for(const name of await readdir(temp))await unlink(join(temp,name));
      await rmdir(temp);
    }
  }, {timeout:120_000}],
});
export {expect};

export async function signIn(page:Page,origin:string,email:string,password:string,destination='/auth/login') {
  await page.goto(origin+destination,{waitUntil:'domcontentloaded'});
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  const [login]=await Promise.all([
    page.waitForResponse(response=>response.url()===origin+'/api/auth/login' && response.request().method()==='POST'),
    page.getByRole('button',{name:'Sign in',exact:true}).click(),
  ]);
  expect(login.ok()).toBe(true);
  await expect(page).not.toHaveURL(/\/auth\/login/);
}
export function observeBrowser(page:Page,expected:number[]=[]){
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',entry=>{if(entry.type()==='error' && !expected.some(status=>entry.text().includes('status of '+status)))errors.push(entry.text());});
  page.on('response',response=>{ if(response.status()>=400 && !expected.includes(response.status()))errors.push(response.status()+' '+new URL(response.url()).pathname); });
  page.on('requestfailed',request=>{const failure=request.failure()?.errorText;if(failure && !/ABORTED|BINDING_ABORTED/.test(failure))errors.push(failure+' '+new URL(request.url()).pathname);});
  return ()=>expect(errors).toEqual([]);
}
