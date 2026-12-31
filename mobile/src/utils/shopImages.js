const SHOP_IMAGES = {
  salon: require('../../assets/shop-salon.jpg'),
  clinic: require('../../assets/shop-clinic.jpg'),
  canteen: require('../../assets/shop-canteen.jpg'),
  repair: require('../../assets/shop-repair.jpg'),
};

export function getShopImage(category = '') {
  const c = category.toLowerCase();
  if (c.includes('salon') || c.includes('barber')) return SHOP_IMAGES.salon;
  if (c.includes('clinic') || c.includes('dental')) return SHOP_IMAGES.clinic;
  if (c.includes('canteen') || c.includes('food') || c.includes('cafe')) return SHOP_IMAGES.canteen;
  if (c.includes('repair') || c.includes('phone') || c.includes('laptop')) return SHOP_IMAGES.repair;
  return SHOP_IMAGES.salon;
}
