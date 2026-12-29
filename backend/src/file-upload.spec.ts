import { UPLOAD_LIMITS } from '@framework/infrastructure';
import {
  Controller,
  INestApplication,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { configureApp } from './configure-app';

@ApiTags('Upload')
@Controller('upload')
class UploadController {
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: UPLOAD_LIMITS }))
  sizeOf(@UploadedFile() file: { buffer: Buffer } | undefined): {
    received: number | null;
  } {
    return { received: file ? file.buffer.length : null };
  }
}

describe('file upload', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [UploadController],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const posting = () => request(app.getHttpServer()).post('/api/upload');

  const uploading = (size: number) =>
    posting().attach('file', Buffer.alloc(size, 1), 'plan.xlsx');

  it('hands the whole file to the handler', async () => {
    const response = await uploading(1000);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ received: 1000 });
  });

  it('refuses a file over 5 MB with 413', async () => {
    const response = await uploading(UPLOAD_LIMITS.fileSize + 1);

    expect(response.status).toBe(413);
  });

  it('hands undefined to the handler when no file is sent', async () => {
    const response = await posting().field('note', 'x');

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ received: null });
  });

  it('refuses a bracketed field name with 400, and keeps answering', async () => {
    // The index alone costs nothing: it is the second field, turning the
    // array into an object, that walks every index below it. The timeout
    // makes a hang fail this case instead of the run.
    const response = await posting()
      .field('a[999999999]', 'x')
      .field('a[b]', 'x')
      .attach('file', Buffer.alloc(10), 'plan.xlsx')
      .timeout(2000);
    const next = await uploading(1000);

    expect(response.status).toBe(400);
    expect(next.status).toBe(201);
  });
});
