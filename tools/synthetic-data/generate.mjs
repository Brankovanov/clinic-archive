import { faker } from '@faker-js/faker';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(scriptDir, 'output');
const imagesDir = path.join(outputDir, 'images');

await mkdir(imagesDir, { recursive: true });

faker.seed(2026);

const patients = Array.from({ length: 100 }, () => {
  const id = faker.string.uuid();
  return {
    id,
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName(),
    dateOfBirth: faker.date.birthdate({ min: 18, max: 90, mode: 'age' }).toISOString().slice(0, 10),
    email: faker.internet.email(),
  };
});

await writeFile(path.join(outputDir, 'patients.json'), JSON.stringify(patients, null, 2));

for (const patient of patients) {
  await sharp({
    create: {
      width: 256,
      height: 256,
      channels: 3,
      background: { r: 220, g: 225, b: 230 },
    },
  })
    .png()
    .toFile(path.join(imagesDir, `${patient.id}.png`));
}

console.log(`Generated ${patients.length} synthetic patients and placeholder images.`);
