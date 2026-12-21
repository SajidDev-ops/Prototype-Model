// Popular electronics in India that DealMind tracks on its own, so every category has products and deals
// even before shoppers search. The server checks a few of these at a time in the background (see tracker.js).
// Add or remove names freely; a name that can't be found is skipped and tried again a few days later.
module.exports = {
  Smartphones: [
    'Apple iPhone 17 (256 GB)', 'Apple iPhone 17 Pro (256 GB)', 'Apple iPhone 17 Pro Max (256 GB)', 'Apple iPhone Air (256 GB)',
    'Apple iPhone 16 (128 GB)', 'Apple iPhone 16 Plus (128 GB)', 'Apple iPhone 16e (128 GB)', 'Apple iPhone 15 (128 GB)',
    'Samsung Galaxy S25 Ultra (12GB/256GB)', 'Samsung Galaxy S25 (12GB/256GB)', 'Samsung Galaxy S25 FE (8GB/256GB)',
    'Samsung Galaxy Z Fold7 (12GB/256GB)', 'Samsung Galaxy Z Flip7 (12GB/256GB)', 'Samsung Galaxy A56 5G (8GB/128GB)',
    'Samsung Galaxy A36 5G (8GB/128GB)', 'Samsung Galaxy A17 5G', 'Samsung Galaxy M36 5G', 'Samsung Galaxy F36 5G',
    'Vivo X300 Pro', 'Vivo X300', 'Vivo V60 5G (8GB/256GB)', 'Vivo T4 5G (8GB/128GB)', 'Vivo T4 Ultra 5G', 'Vivo Y400 5G', 'Vivo Y39 5G',
    'Redmi Note 15 Pro+ 5G', 'Redmi Note 15 Pro 5G', 'Redmi Note 15 5G', 'Redmi Note 14 5G (8GB/128GB)', 'Redmi 15 5G', 'Redmi A5',
    'Xiaomi 15', 'Poco F7 5G', 'Poco X7 Pro 5G', 'Poco M7 5G',
    'OnePlus 15', 'OnePlus 13', 'OnePlus 13R', 'OnePlus Nord 5', 'OnePlus Nord CE5',
    'Google Pixel 10', 'Google Pixel 10 Pro', 'Google Pixel 9a',
    'Nothing Phone (3)', 'Nothing Phone (3a)', 'CMF Phone 2 Pro',
    'iQOO 15', 'iQOO Neo 10', 'iQOO Z10 5G', 'Realme GT 7', 'Realme P4 5G', 'Realme 15 Pro 5G', 'Realme Narzo 80 Pro',
    'OPPO Reno14 5G', 'OPPO F31 5G', 'OPPO A5 5G', 'Motorola Edge 60 Fusion', 'Motorola Edge 60 Pro', 'Motorola G96 5G', 'Motorola G86 Power'
  ],
  Laptops: [
    'Apple MacBook Air 13-inch M4 (16GB/256GB)', 'Apple MacBook Air 15-inch M4 (16GB/512GB)', 'Apple MacBook Pro 14-inch M5',
    'Dell Inspiron 15 3530 Intel Core i5', 'Dell 14 Plus', 'HP Victus 15 gaming laptop', 'HP Pavilion 15 Intel Core i5',
    'HP OmniBook 5', 'Lenovo IdeaPad Slim 3 Intel Core i5', 'Lenovo LOQ 15 gaming laptop RTX 4050', 'Lenovo Legion 5',
    'ASUS Vivobook 15 Intel Core i5', 'ASUS TUF Gaming A15 RTX 4050', 'ASUS ROG Strix G16', 'ASUS Zenbook 14 OLED',
    'Acer Aspire Lite 15', 'Acer Nitro V 15 RTX 4050', 'MSI Thin 15 gaming laptop', 'Samsung Galaxy Book5 Pro'
  ],
  TVs: [
    'Samsung 55 inch Crystal 4K Vista UHD Smart TV', 'LG 55 inch UR75 4K UHD Smart TV', 'Sony Bravia 2 55 inch 4K Google TV',
    'Xiaomi 55 inch X Pro QLED 4K Google TV', 'TCL 55 inch C61K QD-Mini LED 4K TV', 'OnePlus 55 inch Y1S Pro 4K TV',
    'LG 55 inch OLED evo C5', 'Samsung 43 inch Crystal 4K Smart TV', 'Acer 43 inch 4K Google TV', 'Hisense 55 inch E7N 4K QLED'
  ],
  'Earbuds & headphones': [
    'Apple AirPods Pro 3', 'Apple AirPods 4 with Active Noise Cancellation', 'Samsung Galaxy Buds3 Pro', 'Samsung Galaxy Buds Core',
    'Sony WH-1000XM6', 'Sony WH-1000XM5', 'Sony WF-1000XM5', 'Sony WH-CH720N', 'OnePlus Buds 3', 'OnePlus Nord Buds 3 Pro',
    'Nothing Ear (3)', 'CMF Buds 2 Plus', 'boAt Airdopes 141', 'boAt Rockerz 450', 'JBL Tune 770NC', 'JBL Live Beam 3',
    'Bose QuietComfort Ultra Headphones', 'Realme Buds Air 7'
  ],
  Smartwatches: [
    'Apple Watch Series 11 GPS 42mm', 'Apple Watch SE 3 GPS 40mm', 'Apple Watch Ultra 3', 'Samsung Galaxy Watch8 40mm',
    'Samsung Galaxy Watch Ultra', 'OnePlus Watch 3', 'Noise ColorFit Pro 6', 'Amazfit Active 2', 'boAt Wave Sigma 3', 'Fire-Boltt Ninja Call Pro Max'
  ],
  Tablets: [
    'Apple iPad 11th generation A16 Wi-Fi 128GB', 'Apple iPad Air 11-inch M3 Wi-Fi 128GB', 'Apple iPad Pro 11-inch M5', 'Apple iPad mini A17 Pro',
    'Samsung Galaxy Tab S10 FE', 'Samsung Galaxy Tab S11', 'Samsung Galaxy Tab A9+', 'Xiaomi Pad 7', 'Redmi Pad 2', 'OnePlus Pad 3', 'OnePlus Pad Lite', 'Lenovo Idea Tab Pro'
  ],
  Cameras: [
    'Canon EOS R50 with 18-45mm lens', 'Sony ZV-E10 II with 16-50mm lens', 'Sony Alpha 7 IV body', 'Nikon Z50 II with 16-50mm lens',
    'Canon EOS 200D II', 'GoPro HERO13 Black', 'DJI Osmo Action 5 Pro', 'DJI Osmo Pocket 3', 'Insta360 X5'
  ],
  'Gaming consoles': [
    'Sony PlayStation 5 Slim Digital Edition', 'Sony PlayStation 5 Slim disc edition', 'Sony PlayStation 5 Pro', 'Nintendo Switch 2',
    'Xbox Series X', 'Xbox Series S', 'Sony PlayStation Portal', 'Sony DualSense Wireless Controller'
  ],
  Speakers: [
    'JBL Flip 7', 'JBL Charge 6', 'JBL Go 4', 'Sony ULT Field 1', 'Marshall Emberton III', 'boAt Stone 1200',
    'Amazon Echo Dot 5th Gen', 'Samsung HW-B550 soundbar', 'Sony HT-S20R soundbar', 'JBL Cinema SB580 soundbar'
  ],
  Monitors: [
    'LG UltraGear 27GS65F 27 inch gaming monitor', 'Samsung Odyssey G5 27 inch', 'Dell S2425H 24 inch monitor',
    'BenQ GW2790 27 inch monitor', 'Acer Nitro VG240Y 24 inch', 'MSI G244F E2', 'LG 27US550 4K monitor'
  ],
  'Air conditioners': [
    'LG 1.5 Ton 5 Star AI Dual Inverter Split AC', 'Voltas 1.5 Ton 3 Star Inverter Split AC', 'Daikin 1.5 Ton 3 Star Inverter Split AC',
    'Samsung 1.5 Ton 3 Star WindFree Inverter Split AC', 'Panasonic 1.5 Ton 5 Star Inverter Split AC', 'Lloyd 1.5 Ton 3 Star Inverter Split AC',
    'Blue Star 1.5 Ton 3 Star Inverter Split AC', 'Carrier 1.5 Ton 3 Star Inverter Split AC'
  ],
  Refrigerators: [
    'Samsung 253 L 3 Star Double Door Refrigerator', 'LG 242 L 3 Star Frost Free Double Door Refrigerator',
    'Whirlpool 235 L Frost Free Double Door Refrigerator', 'Haier 596 L Side by Side Refrigerator',
    'Samsung 653 L Side by Side Refrigerator', 'Godrej 180 L Single Door Refrigerator', 'LG 185 L 5 Star Single Door Refrigerator'
  ],
  'Washing machines': [
    'LG 7 kg 5 Star Front Load Washing Machine', 'Samsung 8 kg 5 Star Front Load Washing Machine', 'IFB 7 kg 5 Star Front Load Washing Machine',
    'Whirlpool 7.5 kg Fully Automatic Top Load', 'LG 8 kg Fully Automatic Top Load', 'Samsung 7 kg Fully Automatic Top Load',
    'Bosch 8 kg Front Load Washing Machine', 'Godrej 7 kg Semi Automatic Washing Machine'
  ]
};
