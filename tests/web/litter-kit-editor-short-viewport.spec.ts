import { expect, test } from '@playwright/test';
test('kit edit keeps its actions visible while fields scroll on short screens', async ({page,request},info)=>{
test.skip(info.project.name !== 'desktop', 'One deterministic cross-viewport sweep.');
test.setTimeout(150000);
const password='fixture-only-password';const r=await request.post('/api/v1/auth/register',{data:{email:`kit-dialog-${info.project.name}@example.test`,password,ownerName:'Responsive QA',rabbitryName:'Fixture',seedDemo:false}});expect(r.status()).toBe(201);
const {token}=await r.json(); const headers={Authorization:`Bearer ${token}`};
const created = await request.post('/api/v1/litters',{headers,data:{bredDate:'2027-07-01',code:'Responsive kit editor'}});
expect(created.status()).toBe(201);
const {litter}=await created.json();
const kindled=await request.put(`/api/v1/litters/${litter.id}`,{headers,data:{kindleDate:'2027-08-01',bornAlive:1,autoGenerateKits:true}});
expect(kindled.status()).toBe(200);
await page.addInitScript(t=>localStorage.setItem('rabbittree_token',t),token);
for (const [width,height] of [[320,256],[390,300],[667,300],[844,300],[1440,780]]) {
  await page.setViewportSize({width,height});
  await page.goto(`/litters/${litter.id}`);
  const edit=page.getByRole('button',{name:'Edit',exact:true}).first();
  await edit.click();
  const dialog=page.getByRole('dialog',{name:'Edit kit'});
  const close=dialog.getByRole('button',{name:'Close Edit Kit'});
  const save=dialog.getByRole('button',{name:'Save Kit',exact:true});
  for (const action of [close,save]) await expect(action).toBeInViewport({ratio:1});
  const notes=dialog.getByPlaceholder('Notes');
  await notes.fill(`Updated at ${width}px`);
  for (const action of [close,save]) await expect(action).toBeInViewport({ratio:1});
  await save.click();
  await expect(dialog).toBeHidden();
  await edit.click();
  await expect(notes).toHaveValue(`Updated at ${width}px`);
  await close.click();
  await expect(dialog).toBeHidden();
}
});
