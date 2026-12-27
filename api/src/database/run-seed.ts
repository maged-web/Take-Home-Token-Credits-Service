import dataSource from './data-source.js';
import { seed } from './seed.js';

await dataSource.initialize();
try {
  await seed(dataSource);
  console.log('Seed complete.');
} finally {
  await dataSource.destroy();
}
