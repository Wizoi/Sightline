#!/usr/bin/env node

/**
 * Generate PNG icons from SVG placeholders for PWA and App Store requirements
 * Uses sharp for image processing (needs to be installed: npm install sharp)
 * 
 * Usage: node scripts/generate-icons.mjs
 */

import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const ICON_DIR = join(import.meta.dirname, '..', 'public', 'icons');

// Define icon sizes needed for PWA and App Store
const SIZES = [
  { name: 'icon-72x72.png', width: 72, height: 72 },
  { name: 'icon-96x96.png', width: 96, height: 96 },
  { name: 'icon-128x128.png', width: 128, height: 128 },
  { name: 'icon-144x144.png', width: 144, height: 144 },
  { name: 'icon-152x152.png', width: 152, height: 152 },
  { name: 'icon-192x192.png', width: 192, height: 192 },
  { name: 'icon-384x384.png', width: 384, height: 384 },
  { name: 'icon-512x512.png', width: 512, height: 512 },
];

// Import sharp
let sharp;
try {
  const sharpModule = await import('sharp');
  sharp = sharpModule.default;
  console.log('✅ Sharp is available');
} catch (error) {
  console.log('⚠️  Sharp is not installed. Installing...');
  
  // Install sharp
  try {
    const { execSync } = await import('child_process');
    execSync('npm install sharp --save', { stdio: 'inherit' });
    console.log('✅ Sharp installed successfully');
    
    // Now import sharp
    sharp = await import('sharp');
  } catch (installError) {
    console.error('❌ Failed to install sharp:', installError.message);
    console.log('Please install sharp manually: npm install sharp');
    process.exit(1);
  }
}

// SVG template for icons
function createSVG(width, height, text) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#1a1a2e"/>
  <text x="50%" y="50%" font-family="system-ui, -apple-system, sans-serif" font-size="${(width || height) / 3}" font-weight="bold" fill="url(#logoGradient)" text-anchor="middle" dy=".3em">${text}</text>
  <defs>
    <linearGradient id="logoGradient" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#6366f1;stop-opacity:1"/>
      <stop offset="100%" style="stop-color:#8b5cf6;stop-opacity:1"/>
    </linearGradient>
  </defs>
</svg>
`.trim();
}

async function generateIcon(size) {
  const outputPath = join(ICON_DIR, size.name);
  const svgContent = createSVG(size.width, size.height, 'S');
  
  try {
    // Convert SVG to PNG
    const pngBuffer = await sharp(Buffer.from(svgContent))
      .resize(size.width, size.height)
      .png({ quality: 90 })
      .toBuffer();
    
    writeFileSync(outputPath, pngBuffer);
    console.log(`✅ Generated: ${outputPath}`);
    return outputPath;
  } catch (error) {
    console.error(`❌ Failed to generate ${outputPath}:`, error.message);
    throw error;
  }
}

async function main() {
  console.log('Generating PWA icons...\n');
  
  try {
    for (const size of SIZES) {
      await generateIcon(size);
    }
    
    console.log('\n✅ All icons generated successfully!');
    console.log('Location:', ICON_DIR);
    
  } catch (error) {
    console.error('Error generating icons:', error.message);
    process.exit(1);
  }
}

main();
