import { expect, test } from '@playwright/test';
import { generateLocalPlan, MODES, timeToMinutes } from '../src/lib/local-planner';

test('every day type supplies at least three distinct ideas for an unconstrained hour', () => {
  for (const mode of MODES) for (let seed=0;seed<10;seed++) {
    const items=generateLocalPlan({mode:mode.id,startTime:'06:45',endTime:'07:45',seed,budget:'free',energy:'low',place:'anywhere'});
    expect(items.length).toBeGreaterThanOrEqual(3);expect(new Set(items.map(item=>item.title)).size).toBe(items.length);
    let cursor='06:45';for(const item of items){expect(item.start_time).toBe(cursor);expect(timeToMinutes(item.end_time)-timeToMinutes(item.start_time)).toBeGreaterThanOrEqual(5);cursor=item.end_time;}expect(cursor).toBe('07:45');
  }
});

test('inline time entry supports minutes, AM/PM, keyboard adjustments and three useful ideas',async({page})=>{
  await page.goto('/plan');await page.getByLabel('From',{exact:true}).fill('6:45');await page.getByRole('button',{name:'From AM',exact:true}).click();await page.getByLabel('Until',{exact:true}).fill('7:45');await page.getByRole('button',{name:'Until AM',exact:true}).click();
  await expect(page.locator('.duration-note')).toContainText('1 hr');await expect(page.locator('input[type=time]')).toHaveCount(0);
  await page.getByLabel('Until',{exact:true}).press('ArrowUp');await expect(page.getByLabel('Until',{exact:true})).toHaveValue('08:00');await page.getByLabel('Until',{exact:true}).press('ArrowDown');await expect(page.getByLabel('Until',{exact:true})).toHaveValue('07:45');
  await page.getByRole('button',{name:'Make my plan'}).click();await expect(page.locator('.activity-row')).toHaveCount(3);await expect(page.locator('.activity-row').first().locator('time')).toHaveAttribute('datetime','06:45');await expect(page.locator('.timeline-end time')).toHaveAttribute('datetime','07:45');
});

test('Groups navigation leaves the planner and stays on the groups route through reload and back',async({page})=>{
  await page.goto('/plan');await page.getByLabel('Until',{exact:true}).click();await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Groups',exact:true}).click();
  await expect(page).toHaveURL(/\/groups$/);await expect(page.getByRole('heading',{name:'Good days, together.'})).toBeVisible();await page.reload();await expect(page).toHaveURL(/\/groups$/);await page.goBack();await expect(page).toHaveURL(/\/plan$/);
});

test('time entry stays readable and usable on a phone',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/plan');await page.getByLabel('From',{exact:true}).fill('18:45');await expect(page.getByRole('button',{name:'From PM',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.getByLabel('From',{exact:true})).toHaveValue('06:45');
  await page.locator('.time-fields').screenshot({path:test.info().outputPath('mobile-time-controls.png')});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
