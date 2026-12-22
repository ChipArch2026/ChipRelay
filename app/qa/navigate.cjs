'use strict';
// Exercise the same two-level project navigation users see, including the mobile layout.
module.exports=async function navigate(page,title){
 await page.locator('.dw-nav').waitFor();
 if(!await page.locator('.dw-tools').count())await page.locator('.dw-nav [data-v="设计项目"]').click();
 const group=page.locator('.dw-tools');
 await group.waitFor({state:'visible'});
 if(!await group.evaluate(d=>d.open))await group.locator('summary').click();
 await group.locator('button[data-v="'+title+'"]').click()
};
