import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{validate,filterDeals,activeDeals,easternDate}from'./model.mjs';const data=JSON.parse(await readFile('data/deals.json','utf8'));
test('source records validate and IDs are unique',()=>{validate(data);const bad=structuredClone(data);bad.deals.push(bad.deals[0]);assert.throws(()=>validate(bad));});
test('budget filter excludes conditional free meals and unknown prices',()=>{const result=filterDeals(data.deals,{kind:'10'});assert(result.length>0);assert(result.every(d=>d.price!==null&&d.price<=10));assert(!result.some(d=>d.id==='saahil-kids'));});
test('day, inclusive town and search filters combine',()=>{assert.deepEqual(filterDeals(data.deals,{day:1,town:'Ashburn',query:'pizza'}).map(d=>d.id),['andolinis-monday-pizza','broadlands-two-pizzas','broadlands-pizza-wings','broadlands-xlg','scottos-monday','scottos-double','scottos-app-pizza','nicks-pizza']);});
test('Eastern date handles UTC midnight and DST',()=>{assert.equal(easternDate(new Date('2026-09-25T01:00:00Z')),'2026-09-24');assert.equal(easternDate(new Date('2026-01-02T04:00:00Z')),'2026-01-01');});
test('expiration is inclusive and withdrawn offers never publish',()=>{const d=structuredClone(data);d.deals=d.deals.slice(0,1);d.deals[0].validThrough='2026-09-24';assert.equal(activeDeals(d,new Date('2026-09-25T01:00:00Z')).length,1);assert.equal(activeDeals(d,new Date('2026-09-25T12:00:00Z')).length,0);d.deals[0].status='withdrawn';assert.equal(activeDeals(d,new Date('2026-09-24T12:00:00Z')).length,0);});

test('Herndon lunches are filterable by town and day without changing Loudoun matches', () => {
  const ids = [
    'kabuki-herndon-two-roll-lunch',
    'kabuki-herndon-chicken-teriyaki-lunch',
    'crust-herndon-bianca-lunch',
    'hunan-cafe-herndon-chicken-broccoli-lunch',
  ];
  const pilot = activeDeals(data).filter(d => ids.includes(d.id));
  const tuesday = filterDeals(pilot, {day: 2, town: 'Herndon', kind: 'lunch'});
  assert.deepEqual(tuesday.map(d => d.id).sort(), ids.slice().sort());
  assert.deepEqual(filterDeals(tuesday, {day: 1}).map(d => d.restaurant).sort(), ['Crust Pizzeria Napoletana', 'Hunan Cafe']);
  assert.deepEqual(filterDeals(tuesday, {day: 0}).map(d => d.restaurant), ['Sushi Kabuki', 'Sushi Kabuki']);
  assert.equal(filterDeals(tuesday, {town: 'Ashburn'}).length, 0);
  assert(tuesday.every(d => d.start && d.end));
});
