import { expect, test } from '@playwright/test';
test('long litter code and status both fit the summary', async ({page,request},info)=>{
test.skip(info.project.name !== 'desktop', 'One deterministic cross-viewport sweep.');
test.setTimeout(150000);
const password='fixture-only-password';const r=await request.post('/api/v1/auth/register',{data:{email:`litter-summary-${info.project.name}@example.test`,password,ownerName:'Responsive QA',rabbitryName:'Fixture',seedDemo:false}});expect(r.status()).toBe(201);
const {token}=await r.json(); const headers={Authorization:`Bearer ${token}`};
const check = async (target: ReturnType<typeof page.getByText>, width:number)=>{
  await expect(target).toBeVisible();
  const r=await target.evaluate(e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].map(b=>({left:b.left,right:b.right}));});
  expect(r.length).toBeGreaterThan(0);
  for (const box of r) {expect(box.left).toBeGreaterThanOrEqual(-1);expect(box.right).toBeLessThanOrEqual(width+1);}
};
const code='L'.repeat(40);
const a=await request.post('/api/v1/litters',{headers,data:{bredDate:'2027-07-01',code}});
expect(a.status()).toBe(201);
const {litter}=await a.json();
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:780});
  await page.goto(`/litters/${litter.id}`);
  const title=page.getByRole('heading',{name:`Litter ${code}`,exact:true});
  await check(title,width);
  await check(title.locator('..').getByText(litter.status,{exact:true}),width);
}
});
