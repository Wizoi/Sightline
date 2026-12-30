#!/usr/bin/env node

/**
 * Generate PNG icons from SVG placeholders for PWA and App Store requirements
 * This script uses sharp for image processing
 * 
 * Usage: node scripts/generate-icons.js
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ICON_DIR = path.join(__dirname, '..', 'public', 'icons');
const OUTPUT_DIR = path.join(__dirname, '..', 'public', 'icons');

// Define icon sizes needed for PWA and App Store
const SIZES = [
  { name: 'icon-72x72.png', width: 72, height: 72, scale: 1 },
  { name: 'icon-96x96.png', width: 96, height: 96, scale: 1.33 },
  { name: 'icon-128x128.png', width: 128, height: 128, scale: 1.78 },
  { name: 'icon-144x144.png', width: 144, height: 144, scale: 2 },
  { name: 'icon-152x152.png', width: 152, height: 152, scale: 2.18 },
  { name: 'icon-192x192.png', width: 192, height: 192, scale: 2.67 },
  { name: 'icon-384x384.png', width: 384, height: 384, scale: 5.33 },
  { name: 'icon-512x512.png', width: 512, height: 512, scale: 7.11 },
];

// SVG content - simple Sightline logo
const SVG_CONTENT = `
<svg xmlns="http://www.w3.org/2000/svg" width="${(width || 100)}" height="${(height || 100)}">
  <defs>
    <linearGradient id="logoGradient" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#6366f1;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#8b5cf6;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="#1a1a2e"/>
  <text x="50%" y="50%" font-family="system-ui, -apple-system, sans-serif" font-size="40" font-weight="bold" fill="url(#logoGradient)" text-anchor="middle" dy=".3em">${(width || 100) / 5}</text>
</svg>
`.replace(/\${width}/g, width || 100).replace(/\${height}/g, height || 100);

async function generateIcon(size) {
  const outputPath = path.join(OUTPUT_DIR, size.name);
  
  // Read the SVG template
  const svgTemplate = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'icons', `${size.name.replace('.png', '.svg')}`),
    'utf8'
  );
  
  // Replace dimensions in SVG
  const svgContent = svgTemplate
    .replace(/width="[\d]+" height="[\d]+"/g, `width="${size.width}" height="${size.height}"`);
  
  // Convert SVG to PNG using sharp
  await sharp(Buffer.from(svgContent))
    .resize(size.width, size.height)
    .png({ quality: 80 })
    .toFile(outputPath);
  
  console.log(`Generated: ${outputPath}`);
  return outputPath;
}

async function main() {
  console.log('Generating PWA icons...\n');
  
  try {
    for (const size of SIZES) {
      await generateIcon(size);
    }
    
    console.log('\n✅ All icons generated successfully!');
    console.log('Location:', OUTPUT_DIR);
    
  } catch (error) {
    console.error('Error generating icons:', error.message);
    process.exit(1);
  }
}

main();
