import { adminEmail,expect,observeBrowser,signIn,test } from './fixtures';
test('administrator dashboard, chart empty state, reports and responsive sidebar',async({page,fixtures})=>{
  const check=observeBrowser(page);
  await page.setViewportSize({width:1440,height:960});
  await signIn(page,fixtures.url,adminEmail,fixtures.adminPassword);
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
  await expect(page.getByText('Total products',{exact:true})).toBeVisible();
  await expect(page.getByText('No observations for this chart')).toBeVisible();
  await expect(page.getByRole('img',{name:'Stock by category bar chart'})).toBeVisible();
  await page.screenshot({path:'../documentation/screenshots/admin-dashboard.png',fullPage:true,animations:'disabled'});
  const sidebar=page.getByRole('navigation',{name:'Administrator navigation'});
  await sidebar.getByRole('link',{name:'Subcategories',exact:true}).click();
  await expect(page.getByRole('table',{name:'Subcategories'})).toBeVisible();
  await sidebar.getByRole('link',{name:'Reports',exact:true}).click();
  await page.getByLabel('Report subject').selectOption('inventory');
  await page.getByLabel('Group by').selectOption('weekly');
  await page.getByRole('button',{name:'Load report'}).click();
  await expect(page.getByRole('heading',{name:'Available and reserved inventory'})).toBeVisible();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export current CSV'}).click();
  expect((await download).suggestedFilename()).toBe('winestore-inventory-report.csv');
  for(const width of [375,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(width<800){
      await page.getByRole('button',{name:'Toggle administrator navigation'}).press('Enter');
      await expect(sidebar).toBeVisible();
      await page.keyboard.press('Escape');
    }
  }
  check();
});

test('administrator creates a product with validated taxonomy and integer paise',async({page,fixtures})=>{
  const check=observeBrowser(page);
  await signIn(page,fixtures.url,adminEmail,fixtures.adminPassword);
  await page.getByRole('button',{name:'Add product'}).or(page.getByRole('link',{name:'Add product'})).click();
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByText('Product name · This field is required.')).toBeVisible();
  await page.getByLabel('Product name').fill('Browser Demo Tonic');
  await page.getByLabel('Brand',{exact:true}).selectOption({index:1});
  await page.getByLabel('Category',{exact:true}).selectOption({index:1});
  await page.getByLabel('Subcategory',{exact:true}).selectOption({index:1});
  await page.getByLabel('Classification').selectOption('non-alcoholic');
  await page.getByLabel('Country of origin (two-letter code)').fill('IN');
  await page.getByLabel('State or region of origin').fill('Fixture State');
  await page.getByLabel('Volume (mL)').fill('330');
  await page.getByLabel('Description',{exact:true}).fill('Fictional product created by an isolated Playwright test.');
  await page.getByLabel('Initial price (paise)').fill('12345');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('heading',{name:'Browser Demo Tonic'})).toBeVisible();
  await expect(page.getByText('₹123.45')).toBeVisible();
  check();
});
