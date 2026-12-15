import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { configureApp } from './configure-app';

@ApiTags('Echo')
@Controller('echo')
class EchoController {
  @Post()
  lengthOf(@Body() body: Record<string, string>): number {
    return body.text.length;
  }
}

describe('configureApp', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [EchoController],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const posting = (length: number) =>
    request(app.getHttpServer())
      .post('/api/echo')
      .send({ text: 'x'.repeat(length) });

  // An attribute added to a family of thousands of products carries a value
  // for each: about 100 bytes a product, past Express's 100 kB at 1000.
  it('takes a JSON body of nearly 1 MB', async () => {
    const response = await posting(1_000_000);

    expect(response.status).toBe(201);
    expect(response.text).toBe('1000000');
  });

  it('refuses one over 1 MB', async () => {
    const response = await posting(1_100_000);

    expect(response.status).not.toBe(201);
  });
});
