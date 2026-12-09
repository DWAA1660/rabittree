import {test,expect} from '@playwright/test';
test('synthetic responsive schedule and dialogs',async({page,request},info)=>{
test.skip(info.project.name!=='desktop');test.setTimeout(120000);
const reg=await request.post('/api/v1/auth/register',{data:{email:'diagnostic-schedule@example.test',password:'fixture-only-password',ownerName:'Responsive Fixture',rabbitryName:'Fixture',seedDemo:false}});
expect(reg.status()).toBe(201);const {token}=await reg.json();const headers={Authorization:'Bearer '+token};
const create=async(path:string,data:unknown)=>{const r=await request.post('/api/v1'+path,{headers,data});expect(r.status(),await r.text()).toBe(201);return r.json();};
const code='L'.repeat(40),name='W'.repeat(65);
const animal=await create('/rabbits',{name,sex:'doe',breed:'Holland Lop'});
const {litter}=await create('/litters',{code,bredDate:'2027-07-01'});
const today=new Date().toISOString().slice(0,10);
await create('/tasks',{title:'Long animal diagnostic',dueDate:today,rabbitId:animal.id});
await create('/tasks',{title:'Short control diagnostic',dueDate:today});
const kindle=await request.put('/api/v1/litters/'+litter.id,{headers,data:{kindleDate:'2027-08-01',bornAlive:1,autoGenerateKits:true}});expect(kindle.status()).toBe(200);
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for (const width of [320,390,768,1024,1440]){
 await page.setViewportSize({width,height:780});await page.goto('/');
 const row=page.locator('li.overview-task').filter({hasText:'Long animal diagnostic'});await expect(row).toBeVisible();
 console.log('SCHEDULE',width,JSON.stringify(await row.evaluate(el=>{
  const link=el.querySelector('a')!,date=el.querySelector('time')!,check=el.querySelector('button')!;
  const box=(x:Element)=>{const r=x.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),Math.round(r.top),Math.round(r.bottom)]};
  const range=document.createRange();range.selectNodeContents(link);
  return {row:box(el),link:box(link),date:box(date),check:box(check),text:[...range.getClientRects()].map(r=>[Math.round(r.left),Math.round(r.right),Math.round(r.top),Math.round(r.bottom)])};
 })));
}
for(const [width,height] of [[320,256],[390,300],[667,300],[844,300],[1440,780]]){
 await page.setViewportSize({width,height});
 const sample=async(label:string,heading:string,save:string)=>{
  const h=page.getByRole('heading',{name:heading,exact:true});const s=page.getByRole('button',{name:save,exact:true});
  await expect(h).toBeVisible();await expect(s).toBeVisible();
  const rect=async(x:typeof h)=>x.evaluate(e=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]});
  const before=await rect(s);const text=await h.evaluate(e=>{const range=document.createRange();range.selectNodeContents(e);const b=range.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right)]});
  await s.scrollIntoViewIfNeeded({timeout:1500}).catch(()=>{});
  const result=await s.click({trial:true,timeout:1500}).then(()=>true).catch(()=>false);
  console.log('DIALOG',label,width,height,JSON.stringify({text,before,after:await rect(s),reachable:result}));
 };
 await page.goto('/barn');await page.getByRole('button',{name:/Add Cage/}).click();await sample('cage','Add Barn Cage','Save Cage');
 await page.goto('/barn');await page.getByRole('button',{name:/Feed & Supply Inventory/}).click();await page.getByRole('button',{name:'Add Supply Item',exact:true}).click();await sample('inventory','Add Feed / Supply Item','Save Item');
 await page.goto('/litters/'+litter.id);await page.getByRole('button',{name:'Edit Litter',exact:true}).click();await sample('litter-edit','Edit Litter '+code,'Save Litter');
 await page.goto('/litters/'+litter.id);await page.getByRole('button',{name:'Weigh',exact:true}).click();await sample('weigh','Log Kit Weight','Save Weight');
}
});