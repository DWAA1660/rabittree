import { expect, test } from '@playwright/test';
test('long Herd tattoo and cage chips wrap without losing characters', async ({page,request},info)=>{
test.skip(info.project.name !== 'desktop', 'One deterministic cross-viewport sweep.');
test.setTimeout(150000);
const password='fixture-only-password';const r=await request.post('/api/v1/auth/register',{data:{email:`herd-chips-${info.project.name}@example.test`,password,ownerName:'Responsive QA',rabbitryName:'Fixture',seedDemo:false}});expect(r.status()).toBe(201);
const {token}=await r.json(); const headers={Authorization:`Bearer ${token}`};
const check = async (target: ReturnType<typeof page.getByText>, width:number)=>{
  await expect(target).toBeVisible();
  const r=await target.evaluate(e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].map(b=>({left:b.left,right:b.right}));});
  expect(r.length).toBeGreaterThan(0);
  for (const box of r) {expect(box.left).toBeGreaterThanOrEqual(-1);expect(box.right).toBeLessThanOrEqual(width+1);}
};
const tattoo='T'.repeat(40),cage='C'.repeat(40);
const a=await request.post('/api/v1/rabbits',{headers,data:{name:'Herd Layout Fixture',tattoo,cage,sex:'doe',breed:'Holland Lop'}});
expect(a.status()).toBe(201);
const animal=await a.json();
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:780});
  await page.goto('/rabbits');
  const card=page.locator(`a[href="/rabbits/${animal.id}"]`);
  await check(card.getByText(`#${tattoo}`,{exact:true}),width);
  await check(card.getByText(`Cage ${cage}`,{exact:true}),width);
  await card.click({trial:true});
}
});
