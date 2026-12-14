// Alameen Veg Cafe - Pure Veg Burgers, Sandwiches & Ice Creams
//
// Prices are the cafe's own price + ALAMEEN_MARKUP (Rs 29) on every dish.

export const ALAMEEN_VEG_CAFE_HOTEL_ID = 'alameen_veg_cafe';
export const ALAMEEN_VEG_CAFE_HOTEL_NAME = 'Alameen Veg Cafe';
export const ALAMEEN_MARKUP = 29;

export interface AlameenVegCafeMenuItem {
  name: string;
  price: number;
  note?: string;
  image?: string;
  isVeg: boolean;
}

export interface AlameenVegCafeMenuCategory {
  title: string;
  items: AlameenVegCafeMenuItem[];
}

// Cafe prices as sent by the owner, before the markup.
const BASE: AlameenVegCafeMenuCategory[] = [
  {
    title: 'Burgers',
    items: [
      {
        name: 'Cheese Burger',
        price: 100,
        image: '/menu/vegcafe/cheese-burger.jpg',
        note: 'Veg burger with a slice of melted cheese, fresh veggies and creamy sauces',
        isVeg: true,
      },
      {
        name: 'Aloo Tikka Burger (Normal)',
        price: 70,
        image: '/menu/vegcafe/aloo-tikka-burger.jpg',
        note: 'Crispy spiced aloo tikka patty burger with fresh veggies and creamy sauces',
        isVeg: true,
      },
      {
        name: 'Aloo Tikka Cheese Burger',
        price: 100,
        image: '/menu/vegcafe/aloo-tikka-cheese-burger.jpg',
        note: 'Crispy aloo tikka patty burger loaded with rich melted cheese',
        isVeg: true,
      },
      {
        name: 'Paneer Tikka Burger (Normal)',
        price: 100,
        image: '/menu/vegcafe/paneer-tikka-burger.jpg',
        note: 'Flavorful paneer tikka patty burger with crisp lettuce and dressing',
        isVeg: true,
      },
      {
        name: 'Paneer Tikka Cheese Burger',
        price: 120,
        image: '/menu/vegcafe/paneer-tikka-cheese-burger.jpg',
        note: 'Spiced paneer tikka patty burger topped with melted cheese',
        isVeg: true,
      },
    ],
  },
  {
    title: 'Sandwiches',
    items: [
      {
        name: 'Normal Sandwich',
        price: 70,
        image: '/menu/vegcafe/normal-sandwich.jpg',
        note: 'Classic fresh vegetable sandwich layered with green chutney',
        isVeg: true,
      },
      {
        name: 'Cheese Grill Sandwich',
        price: 90,
        image: '/menu/vegcafe/cheese-grill-sandwich.jpg',
        note: 'Crispy toasted grill sandwich stuffed with melted cheese and veggies',
        isVeg: true,
      },
      {
        name: 'Corn Cheese Sandwich',
        price: 100,
        image: '/menu/vegcafe/corn-cheese-sandwich.jpg',
        note: 'Sweet golden corn and melted cheese grilled to crisp perfection',
        isVeg: true,
      },
      {
        name: 'Paneer Cheese Sandwich',
        price: 120,
        image: '/menu/vegcafe/paneer-cheese-sandwich.jpg',
        note: 'Spiced paneer cubes and melted cheese grilled sandwich',
        isVeg: true,
      },
    ],
  },
  {
    title: 'Ice Creams',
    items: [
      {
        name: 'Gadbad Ice Cream',
        price: 100,
        image: '/menu/vegcafe/gadbad-ice-cream.jpg',
        note: 'Classic coastal layered ice cream with fruits, jelly, dry fruits and scoops',
        isVeg: true,
      },
      {
        name: 'Fruit Salad with Ice Cream',
        price: 120,
        image: '/menu/vegcafe/fruit-salad-with-ice-cream.jpg',
        note: 'Fresh seasonal chopped fruits topped with creamy ice cream',
        isVeg: true,
      },
      {
        name: 'DBC (Death by Chocolate)',
        price: 130,
        image: '/menu/vegcafe/dbc.jpg',
        note: 'Decadent chocolate brownie, hot fudge, chocolate ice cream and crunchy nuts',
        isVeg: true,
      },
      {
        name: 'Alameen Veg Cafe Special Ice Cream',
        price: 150,
        image: '/menu/vegcafe/special-ice-cream.jpg',
        note: 'House special loaded ice cream sundae with rich toppings and dry fruits',
        isVeg: true,
      },
    ],
  },
];

export const ALAMEEN_VEG_CAFE_MENU: AlameenVegCafeMenuCategory[] = BASE.map((c) => ({
  ...c,
  items: c.items.map((i) => ({ ...i, price: i.price + ALAMEEN_MARKUP })),
}));
