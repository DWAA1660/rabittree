import {test,expect} from '@playwright/test';
test('Barn schedule wraps linked animal names within the available column',async({page,request},info)=>{
test.skip(info.project.name!=='desktop');test.setTimeout(120000);
const reg=await request.post('/api/v1/auth/register',{data:{email:'schedule-wrap@example.test',password:'fixture-only-password',ownerName:'Responsive Fixture',rabbitryName:'Fixture',seedDemo:false}});
expect(reg.status()).toBe(201);const {token}=await reg.json();const headers={Authorization:'Bearer '+token};
const create=async(path:string,data:unknown)=>{const r=await request.post('/api/v1'+path,{headers,data});expect(r.status(),await r.text()).toBe(201);return r.json();};
const name='W'.repeat(65);
const animal=await create('/rabbits',{name,sex:'doe',breed:'Holland Lop'});
await create('/tasks',{title:'Long animal link',dueDate:new Date().toISOString().slice(0,10),rabbitId:animal.id});
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for(const width of [320,390,768,1024,1440]){
 await page.setViewportSize({width,height:780});
 await page.goto('/');
 const row=page.locator('li.overview-task').filter({hasText:'Long animal link'});
 const link=row.getByRole('link',{name,exact:true});
 await expect(link).toHaveAttribute('href','/rabbits/'+animal.id);
 await expect(row.locator('time')).toBeVisible();
 const layout=await link.evaluate(e=>{
  const range=document.createRange();range.selectNodeContents(e);
  const col=e.parentElement!.getBoundingClientRect();
  const date=e.closest('li')!.querySelector('time')!.getBoundingClientRect();
  return {left:col.left,right:Math.min(col.right,date.left),text:[...range.getClientRects()].map(r=>({l:r.left,r:r.right}))};
 });
 expect(layout.text.length).toBeGreaterThan(0);
 for(const rect of layout.text){expect(rect.l).toBeGreaterThanOrEqual(layout.left-1);expect(rect.r).toBeLessThanOrEqual(layout.right+1);}
 await row.getByRole('button',{name:'Complete Long animal link'}).click({trial:true});
}
});