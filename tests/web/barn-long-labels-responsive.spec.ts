import { expect, test } from '@playwright/test';
test('Barn long labels stay readable without pushing edit actions offscreen', async ({page,request},info)=>{
test.skip(info.project.name !== 'desktop', 'One deterministic cross-viewport sweep.');
test.setTimeout(150000);
const password='fixture-only-password';const r=await request.post('/api/v1/auth/register',{data:{email:`barn-wrap-${info.project.name}@example.test`,password,ownerName:'Responsive QA',rabbitryName:'Fixture',seedDemo:false}});expect(r.status()).toBe(201);
const {token}=await r.json(); const headers={Authorization:`Bearer ${token}`};
const code='C'.repeat(40), tattoo='T'.repeat(40), name='W'.repeat(65), itemName='S'.repeat(65);
const create=async(path:string,data:unknown)=>{const z=await request.post('/api/v1'+path,{headers,data});expect(z.status()).toBe(201);return z.json();};
const animal=await create('/rabbits',{name,tattoo,cage:code,sex:'doe',breed:'Holland Lop'});
await create('/barn/cages',{code,section:'Responsive cage test'});
await create('/barn/inventory',{name:itemName,quantity:3,unit:'bags',reorderLevel:2,category:'feed'});
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);

for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:780});
  await page.goto('/barn');
  const cageCode=page.getByText(code,{exact:true});
  const occupant=page.locator(`a[href="/rabbits/${animal.id}"]`);
  const boundedText=async(target:typeof cageCode)=>{
    await expect(target).toBeVisible();
    const bounds = await target.evaluate(element=>{
      const range=document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].map(rect=>({left:rect.left,right:rect.right}));
    });
    expect(bounds.length).toBeGreaterThan(0);
    for(const rect of bounds){
      expect(rect.left).toBeGreaterThanOrEqual(-1);
      expect(rect.right).toBeLessThanOrEqual(width+1);
    }
  };
  await boundedText(cageCode);
  await boundedText(occupant.getByText(name,{exact:false}));
  await boundedText(occupant.getByText(tattoo,{exact:true}));
  await page.getByTitle('Edit cage',{exact:true}).click({trial:true});
  await page.getByRole('button',{name:/Feed & Supply Inventory/}).click();
  await boundedText(page.getByRole('heading',{name:itemName,exact:true}));
  await page.getByTitle('Edit item',{exact:true}).click({trial:true});
}
});
