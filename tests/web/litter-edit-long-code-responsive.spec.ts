import {test,expect} from '@playwright/test';
test('Edit Litter wraps its long code next to a usable Close control',async({page,request},info)=>{
test.skip(info.project.name!=='desktop');test.setTimeout(120000);
const reg=await request.post('/api/v1/auth/register',{data:{email:'litter-edit-wrap@example.test',password:'fixture-only-password',ownerName:'Responsive Fixture',rabbitryName:'Fixture',seedDemo:false}});
expect(reg.status()).toBe(201);const {token}=await reg.json();const headers={Authorization:'Bearer '+token};
const create=async(path:string,data:unknown)=>{const r=await request.post('/api/v1'+path,{headers,data});expect(r.status(),await r.text()).toBe(201);return r.json();};
const code='L'.repeat(40);
const {litter}=await create('/litters',{code,bredDate:'2027-07-01'});
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for(const [width,height] of [[320,256],[390,300],[667,300],[844,300],[1440,780]]){
 await page.setViewportSize({width,height});
 await page.goto('/litters/'+litter.id);
 await page.getByRole('button',{name:'Edit Litter',exact:true}).click();
 const title=page.getByRole('heading',{name:'Edit Litter '+code,exact:true});
 const close=page.getByRole('button',{name:'Close Edit Litter',exact:true});
 await expect(close).toBeInViewport({ratio:1});
 await expect(title).toBeVisible();
 const layout=await title.evaluate(e=>{
  const range=document.createRange();range.selectNodeContents(e);
  const bar=e.parentElement!.getBoundingClientRect();
  const close=e.parentElement!.querySelector('button')!.getBoundingClientRect();
  return {left:bar.left,right:Math.min(bar.right,close.left),text:[...range.getClientRects()].map(r=>({l:r.left,r:r.right}))};
 });
 expect(layout.text.length).toBeGreaterThan(0);
 for(const rect of layout.text){expect(rect.l).toBeGreaterThanOrEqual(layout.left-1);expect(rect.r).toBeLessThanOrEqual(layout.right+1);}
 await close.click();await expect(title).toBeHidden();
}
});