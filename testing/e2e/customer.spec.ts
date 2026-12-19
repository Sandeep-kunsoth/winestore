import { customerEmail,expect,observeBrowser,signIn,test } from './fixtures';
test('customer dashboard, address ownership, reviews and notifications',async({page,fixtures})=>{
  const check=observeBrowser(page,[404]);
  await signIn(page,fixtures.url,customerEmail,fixtures.customerPassword,'/auth/login?returnUrl=%2Faccount');
  await expect(page.getByRole('heading',{name:'Welcome, Fictional Browser Customer'})).toBeVisible();
  await page.screenshot({path:'../documentation/screenshots/customer-dashboard.png',fullPage:true,animations:'disabled'});
  await page.getByRole('navigation',{name:'My account'}).getByRole('link',{name:'Saved addresses'}).click();
  await expect(page.getByText('Fixture Street',{exact:false})).toBeVisible();
  await page.goto(fixtures.url+'/account/support/'+fixtures.foreignTicket);
  await expect(page.getByText('Support ticket not found.')).toBeVisible();
  await expect(page.getByText('Private fixture content')).toHaveCount(0);
  await page.goto(fixtures.url+'/products/'+fixtures.productId);
  await expect(page.getByRole('heading',{name:'Customer reviews'})).toBeVisible();
  await page.getByLabel('Rating (1–5)').fill('5');
  await page.getByLabel('Title',{exact:true}).fill('Browser review');
  await page.getByLabel('Review',{exact:true}).fill('Testing the fictional catalog.');
  await page.getByRole('button',{name:'Submit review'}).click();
  await expect(page.getByRole('heading',{name:'Browser review'})).toBeVisible();
  await page.getByRole('link',{name:'Manage my reviews'}).click();
  await expect(page.getByText('published',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Edit review'}).click();
  await page.getByLabel('Title',{exact:true}).fill('Edited browser review');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('heading',{name:'Edited browser review'})).toBeVisible();
  await page.getByRole('button',{name:'Delete review'}).click();
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText('No reviews yet',{exact:true})).toBeVisible();
  await page.goto(fixtures.url+'/account/notifications');
  await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toBeVisible();
  check();
});

test('guest catalog, search, URL filters, and responsive navigation at four widths',async({page,fixtures})=>{
  const check=observeBrowser(page);
  for(const width of [375,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto(fixtures.url);
    await expect(page.getByRole('heading',{name:'Winestore demo catalog'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Explore Categories'})).toBeVisible();
    await expect(page.locator('.product-card').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(width<900){
      await page.getByRole('button',{name:'Toggle navigation'}).press('Enter');
      await expect(page.getByRole('navigation',{name:'Catalog navigation'})).toBeVisible();
      await page.keyboard.press('Escape');
    }
    if(width===375 || width===1440){
      await page.screenshot({path:'../documentation/screenshots/storefront-'+width+'.png',animations:'disabled'});
    }
  }
  fixtures.resetRateLimits();
  await page.getByRole('searchbox').count().then(async count=>{
    const search=count ? page.getByRole('searchbox') : page.getByLabel('Search beverages');
    await search.fill('soda');
  });
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page).toHaveURL(/\/search\?q=soda/);
  await expect(page.getByRole('heading',{name:'Search results'})).toBeVisible();
  await page.getByLabel('Classification').selectOption('non-alcoholic');
  await page.getByRole('button',{name:'Apply filters'}).click();
  await expect(page).toHaveURL(/classification=non-alcoholic/);
  await expect(page.locator('.product-card').first()).toBeVisible();
  await page.getByLabel('Sort by').selectOption('price-asc');
  await expect(page).toHaveURL(/sort=price-asc/);
  check();
});
