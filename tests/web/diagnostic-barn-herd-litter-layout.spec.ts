import { expect, test } from '@playwright/test';
test('responsive audit for long Herd/Barn labels and short kit dialog', async ({page,request},info)=>{
test.skip(info.project.name !== 'desktop', 'One deterministic cross-viewport sweep.');
test.setTimeout(150000);
const password='fixture-only-password';const r=await request.post('/api/v1/auth/register',{data:{email:`ui-layout-${info.project.name}@example.test`,password,ownerName:'Responsive QA',rabbitryName:'Fixture',seedDemo:false}});expect(r.status()).toBe(201);
const {token}=await r.json(); const headers={Authorization:`Bearer ${token}`};
const code='C'.repeat(40), tattoo='T'.repeat(40), name='W'.repeat(65);
const create=async(path:string,data:unknown)=>{const z=await request.post('/api/v1'+path,{headers,data});expect(z.status()).toBe(201);return z.json();};
const animal=await create('/rabbits',{name,tattoo,cage:code,sex:'doe',breed:'Holland Lop'});
await create('/barn/cages',{code,section:'Responsive cage test'});
await create('/barn/inventory',{name:'S'.repeat(65),quantity:3,unit:'bags',reorderLevel:2,category:'feed'});
const {litter}=await create('/litters',{bredDate:'2027-07-01',code:'L'.repeat(40)});
const k=await request.put(`/api/v1/litters/${litter.id}`,{headers,data:{kindleDate:'2027-08-01',bornAlive:1,autoGenerateKits:true}});expect(k.status()).toBe(200);
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for(const width of [320,390,768,1024,1440]){
 await page.setViewportSize({width,height:780});
 for(const [path,target] of [['/rabbits',name],['/rabbits/'+animal.id,name],['/barn',code],['/litters/'+litter.id,'L'.repeat(40)]]){
  await page.goto(path); await expect(page.getByText(target,{exact:false}).first()).toBeVisible();
  console.log('RESP',width,path,await page.evaluate(()=>({viewport:window.innerWidth,doc:document.documentElement.scrollWidth,root:document.querySelector('main')?.scrollWidth,overrides:[...document.querySelectorAll('main h1, main h3, main .font-mono')].filter(e=> e.clientWidth>0 && e.scrollWidth>e.clientWidth+2).slice(0,6).map(e=>[e.textContent?.slice(0,70),e.clientWidth,e.scrollWidth,e.getBoundingClientRect().right]),right:Array.from(document.querySelectorAll('main *')).filter(e=>e.getBoundingClientRect().right>window.innerWidth+1&&e.getClientRects().length).slice(0,6).map(e=>[(e.textContent||'').slice(0,77),Math.round(e.getBoundingClientRect().right)])})));
 }
 await page.goto('/barn');await page.getByRole('button',{name:/Feed & Supply Inventory/}).click();await expect(page.getByRole('heading',{name:'S'.repeat(65)})).toBeVisible();console.log('INV',width,await page.evaluate(()=>({viewport:window.innerWidth,doc:document.documentElement.scrollWidth,header:document.querySelector('article h3')?.getBoundingClientRect().right})));
}
for(const [width,height] of [[320,256],[390,300],[667,300],[844,300]]){
 await page.setViewportSize({width,height});await page.goto(`/litters/${litter.id}`);
 await page.getByRole('button',{name:'Edit',exact:true}).first().click();const dialog=page.getByRole('dialog',{name:'Edit kit',exact:true});
 const canSave=await dialog.getByRole('button',{name:'Save Kit',exact:true}).evaluate((n)=>{const b=n.getBoundingClientRect();return{top:b.top,bottom:b.bottom,vh:innerHeight}});
 const canClose=await dialog.getByRole('button',{name:'Close Edit Kit',exact:true}).evaluate((n)=>{const b=n.getBoundingClientRect();return{top:b.top,bottom:b.bottom,vh:innerHeight}});
 console.log('KIT DIALOG',width,height,canSave,canClose,await dialog.evaluate(e=>({height:e.clientHeight,scrollHeight:e.scrollHeight,overflow:getComputedStyle(e).overflowY})));
}
});