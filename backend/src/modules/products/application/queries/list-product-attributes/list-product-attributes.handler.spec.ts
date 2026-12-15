import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { ListProductAttributesHandler } from './list-product-attributes.handler';

describe('ListProductAttributesHandler', () => {
  it('lists every attribute with its values, as they were defined', async () => {
    const world = new ProductClassificationWorld();
    world.attribute('نوع کابل', 'ساده', 'ترکیبی');
    world.attribute('مارک');
    const sut = new ListProductAttributesHandler(world.attributes);

    expect(await sut.execute()).toEqual([
      {
        id: world.idOf('نوع کابل'),
        name: 'نوع کابل',
        values: [
          { id: world.idOf('ساده'), name: 'ساده' },
          { id: world.idOf('ترکیبی'), name: 'ترکیبی' },
        ],
      },
      { id: world.idOf('مارک'), name: 'مارک', values: [] },
    ]);
  });
});
