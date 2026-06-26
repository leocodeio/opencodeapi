import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS for local development
  app.enableCors({
    origin: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`\n  🚀 OpenCode API running at http://localhost:${port}`);
  console.log(`  📖 API Docs:  http://localhost:${port}/docs`);
  console.log(`  💬 Chat UI:   http://localhost:${port}\n`);
}

bootstrap();
