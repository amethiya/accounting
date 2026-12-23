import { webEntry } from './define.js';
import type { FeatureEntry } from '../../types.js';

export const manufacturingEntries: FeatureEntry[] = [
  webEntry({
    id: 'web.manufacturing.orders',
    category: 'inventory',
    route: '/manufacturing/orders',
    allOf: ['manufacturing.view'],
    featureGate: 'manufacturing',
    related: ['web.manufacturing.recipes', 'web.manufacturing.report'],
    en: {
      title: 'Work orders',
      description: 'Plan how many units to make, take the materials, and put finished goods into stock.',
      synonyms: ['production order', 'manufacturing order', 'job card', 'make goods', 'finished goods entry'],
      guide: {
        steps: [
          'Turn on Manufacturing and Inventory under Settings, Features.',
          'Open Inventory, then Manufacturing.',
          'Choose New work order, pick a recipe and a quantity.',
          'Choose Take materials when work starts.',
          'Choose Finish goods when units are ready.',
        ],
      },
    },
    hi: {
      title: 'कार्य आदेश',
      description: 'कितने बनाने हैं तय करें, सामग्री लें और तैयार माल स्टॉक में डालें।',
      synonyms: ['उत्पादन आदेश', 'माल बनाना'],
      guide: {
        steps: [
          'Settings, Features में Manufacturing और Inventory चालू करें।',
          'Inventory में Manufacturing खोलें।',
          'New work order में रेसिपी और मात्रा चुनें।',
          'काम शुरू होने पर Take materials चुनें।',
          'इकाइयाँ तैयार होने पर Finish goods चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.manufacturing.recipes',
    category: 'inventory',
    route: '/manufacturing/recipes',
    allOf: ['manufacturing.view'],
    featureGate: 'manufacturing',
    related: ['web.manufacturing.orders'],
    en: {
      title: 'Recipes',
      description: 'The materials that go into each thing you make, and what one should cost.',
      synonyms: ['bill of materials', 'bom', 'formula', 'components list', 'raw material list'],
      guide: {
        steps: [
          'Open Inventory, then Manufacturing.',
          'Choose Recipes, then Add recipe.',
          'Pick what is made and list its materials.',
          'Add labour and other cost, then choose Save.',
        ],
      },
    },
    hi: {
      title: 'रेसिपी',
      description: 'हर चीज़ में लगने वाली सामग्री और एक की अनुमानित लागत।',
      synonyms: ['बीओएम', 'कच्चा माल सूची'],
      guide: {
        steps: [
          'Inventory में Manufacturing खोलें।',
          'Recipes चुनें, फिर Add recipe।',
          'क्या बनता है चुनें और सामग्री लिखें।',
          'मज़दूरी और अन्य खर्च जोड़कर Save चुनें।',
        ],
      },
    },
  }),
  webEntry({
    id: 'web.manufacturing.report',
    category: 'inventory',
    route: '/manufacturing/report',
    allOf: ['manufacturing.view'],
    featureGate: 'manufacturing',
    related: ['web.manufacturing.orders'],
    en: {
      title: 'Production report',
      description: 'What was made in a period, its cost, and materials used against the recipe.',
      synonyms: ['production cost', 'material variance', 'consumption report', 'yield report'],
      guide: {
        steps: [
          'Open Inventory, then Manufacturing.',
          'Choose Report.',
          'Set the dates.',
        ],
      },
    },
    hi: {
      title: 'उत्पादन रिपोर्ट',
      description: 'किसी अवधि में क्या बना, उसकी लागत, और रेसिपी के मुकाबले लगी सामग्री।',
      synonyms: ['उत्पादन लागत', 'खपत रिपोर्ट'],
      guide: {
        steps: [
          'Inventory में Manufacturing खोलें।',
          'Report चुनें।',
          'तारीखें चुनें।',
        ],
      },
    },
  }),
];
