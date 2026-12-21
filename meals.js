// 內建餐點清單。來源與備註在 data/meal-catalog.json，兩邊由測試比對，要一起改。
// 編號一旦發布就不能改、也不能給別的餐點用，否則使用者的常吃清單會指到錯的餐點。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Meals = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OK = 'official';
  const UNSURE = 'unverified';
  const ODD = 'conflict';

  // 每項：[編號, 名稱, 大卡, 蛋白質公克, 狀態, 半飯大卡]。null 是查不到，不是 0。
  const brands = [
    { id: 'missenergy', name: '能量小姐', hint: '官網沒有標蛋白質。', items: [
      [1, '香滷雞腿', 602, null, OK, 488],
      [2, '鹽烤鯖魚', 542, null, OK, 429],
      [3, '泡菜豬里肌', 469, null, OK, 355],
      [4, '水煮嫩雞胸', 546, null, OK, 432],
      [5, '蒜泥豬里肌', 470, null, OK, 357],
      [6, '韓式菇菇雞', 602, null, OK, 488],
      [7, '麻香口水雞', 578, null, OK, 465],
      [8, '清滷牛腱', 527, null, OK, 413],
      [9, '日式蔥鹽雞', 350, null, ODD, 237],
      [10, '泰式打拋雞', 505, null, OK, 395],
      [11, '厚切牛肉排', 591, null, OK, 478],
      [12, '日式壽喜牛便當', 686, null, OK, 572],
      [13, '照燒雞腿排', 632, null, OK, 518],
      [14, '鷹嘴豆咖哩', 624, null, OK, 510],
      [15, '菜飯餐盒', 350, null, OK, 237],
    ] },
    { id: 'theproteinbox', name: '蛋白盒子', hint: '官網沒有說明熱量是否含飯和醬。公克數沒有註明項目，這裡當作蛋白質。', items: [
      [1, '黑胡椒香煎雞胸', null, null, OK],
      [2, '海苔香煎雞胸', null, null, OK],
      [3, '蒙特婁香煎雞胸', null, null, OK],
      [4, '四川麻辣雞胸', 597, 32, OK],
      [5, '青蔥海鹽雞胸', 581, 30.1, OK],
      [6, '漢方藥膳嫩雞腿', 602, 33.2, OK],
      [7, '檸檬雞腿排', 565, 28.6, OK],
      [8, '紐奧良雞腿排', 540, 24.6, OK],
      [9, '青花椒雞腿排', 591, 27.4, OK],
      [10, '醬濃香烤雞腿排', 594, 27, OK],
      [11, '打拋豬', 570, 19.5, OK],
      [12, '正韓泡菜豬', 534, 21.6, OK],
      [13, '菲力豬排', 619, 33.9, OK],
      [14, '松阪豬', 657, 30.4, OK],
      [15, '壽喜牛五花', 870, 32.1, OK],
      [16, '燒肉店漢堡排', 712, 31.7, OK],
      [17, '私房滷牛腱', 552, 26, OK],
      [18, '板腱牛排', 709, 41.9, OK],
      [19, '減鹽味噌烤鱸魚', 592, 43.1, OK],
      [20, '薄鹽烤鮭魚', 645, 40.8, OK],
      [21, '素排骨', 722, 27.7, OK],
    ] },
    { id: 'mika', name: '米卡蒸烤盒餐', hint: '數字來自外送平台的搜尋摘要，清單不完整。', items: [
      [1, '挪威烤鯖魚', 484, 34, UNSURE],
      [2, '蒜泥白肉', 504, 36, UNSURE],
      [3, '香料火烤雞胸', 528, 46, UNSURE],
      [4, '蒜香椒鹽雞胸', 531, 40, UNSURE],
      [5, '烤鮭魚（江南店）', 605, 47, UNSURE],
      [6, '厚切烤鮭魚（和平店）', 620, 42, UNSURE],
      [7, '法式羅勒烤雞腿', 627, 51, UNSURE],
      [8, '水煮特餐（雙拼）', 704, 62, UNSURE],
      [9, '特製滷牛腱', null, null, UNSURE],
    ] },
    { id: 'seven-eleven', name: '7-11', hint: '有些品項官網沒有標熱量。', items: [
      [1, '21Plus好食蛋白飯糰拌拌餐', 351, null, OK],
      [2, '香蒜烤雞鮮蔬餐盒', 374, null, OK],
      [3, '溫野菜-和風時蔬涮肉餐盒', 384, null, OK],
      [4, '豆酥烤魚鮮蔬餐盒', 418, null, OK],
      [5, '21Plus主廚烤雞時蔬餐', 432, null, OK],
      [6, '增雞蛋白餐', 595, null, OK],
      [7, '高鐵-植感風蛋白餐', 640, 22.4, OK],
      [8, '極饗-豪華秘製雙拼餐盒', 715, null, OK],
      [9, '握便當-黑胡椒烤雞', 334, null, UNSURE],
      [10, '握便當-增雞蛋白餐', null, null, UNSURE],
      [11, '21Plus蔥油雞時蔬餐', null, null, UNSURE],
      [12, '香草岩鹽雞胸鮮蔬餐盒', null, null, OK],
      [13, '香滷牛時蔬餐盒', null, null, OK],
      [14, '香烤雙拼餐盒', null, null, OK],
      [15, '豆酥烤魚時蔬餐盒', null, null, OK],
      [16, '麻油雞腿溫時蔬', null, null, OK],
    ] },
    { id: 'familymart', name: '全家', hint: '數字來自第三方文章，餐點可能已改版或停售。', items: [
      [1, '嫩烤香料雞胸排蔬滿盒', 266, null, UNSURE],
      [2, '烤蛋白餐盒', 438, 28.2, UNSURE],
      [3, '美式雞丁餐盒', 451, 26.5, UNSURE],
      [4, '健身G肉餐盒', 481, null, ODD],
      [5, 'BBQ雞丁白花椰餐盒', 365, 19, UNSURE],
      [6, '烤多蛋白餐盒', 463, 22.2, UNSURE],
      [7, '兔兔好想吃餐盒', 531, null, UNSURE],
      [8, '海陸雙拼肉肉餐盒', null, 30, UNSURE],
    ] },
  ];

  // 正常飯和半飯各算一款，可以分別加星號。
  const items = [];
  for (const b of brands) {
    for (const [no, name, kcal, protein, status, half] of b.items) {
      const id = `${b.id}-${String(no).padStart(2, '0')}`;
      const add = (id, name, kcal, rice) => items.push({ id, brand: b.id, name, fullName: `${b.name} ${name}`, kcal, protein, status, rice });
      if (half === undefined) add(id, name, kcal, null);
      else {
        add(id, `${name}（正常飯）`, kcal, 'full');
        add(`${id}-half`, `${name}（半飯）`, half, 'half');
      }
    }
  }

  return { COPIED_ON: '2026-12-20', brands: brands.map(({ id, name, hint }) => ({ id, name, hint })), items };
});
