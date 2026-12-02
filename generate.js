import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const contentDir = path.join(__dirname, 'src', 'content');
let fixedCount = 0;

function walkDir(dir) {
  const files = fs.readdirSync(dir);
  
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    
    if (stat.isDirectory()) {
      walkDir(fullPath); // 递归遍历子文件夹
    } else if (file === 'index.md') {
      let content = fs.readFileSync(fullPath, 'utf8');
      
      // 匹配 description: 后面为空、或只有空白字符的情况
      // 例如 "description:\n" 或 "description: \n" 或 "description:  \r\n"
      const regex = /^description:[ \t]*$/gm;
      
      if (regex.test(content)) {
        // 将其替换为 description: ""
        content = content.replace(regex, 'description: ""');
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log(`✅ 已修复空简介: ${fullPath}`);
        fixedCount++;
      }
    }
  }
}

console.log('开始扫描并修复空简介...');
walkDir(contentDir);
console.log(`\n🎉 完成！共修复了 ${fixedCount} 个文件。`);