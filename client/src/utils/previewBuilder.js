export const buildPreviewHtml = (htmlContent, workspaceFiles) => {
  if (!htmlContent) return '';
  let finalHtml = htmlContent;
  
  workspaceFiles.forEach(file => {
    if (file.type === 'folder' || !file.content) return;
    
    // Escape dots in filename for regex
    const safeName = file.name.replace(/\./g, '\\.');

    if (file.name.endsWith('.css')) {
      const regex = new RegExp(`<link[^>]*href=["'](?:\\.\\/)?(?:[^"']*\\/)?${safeName}["'][^>]*>`, 'gi');
      if (regex.test(finalHtml)) {
        // Replace <link> with inline <style>
        finalHtml = finalHtml.replace(regex, `<style>\n${file.content}\n</style>`);
      } else {
        // Auto-inject if not linked
        if (finalHtml.includes('</head>')) {
          finalHtml = finalHtml.replace('</head>', `\n<style>\n/* Auto-injected ${file.name} */\n${file.content}\n</style>\n</head>`);
        } else {
          finalHtml += `\n<style>\n/* Auto-injected ${file.name} */\n${file.content}\n</style>`;
        }
      }
    } else if (file.name.endsWith('.js')) {
      const regex = new RegExp(`<script[^>]*src=["'](?:\\.\\/)?(?:[^"']*\\/)?${safeName}["'][^>]*><\\/script>`, 'gi');
      if (regex.test(finalHtml)) {
        // Replace <script src="..."> with inline script
        finalHtml = finalHtml.replace(regex, `<script>\n${file.content}\n</script>`);
      } else {
        // Auto-inject if not linked
        if (finalHtml.includes('</body>')) {
          finalHtml = finalHtml.replace('</body>', `\n<script>\n// Auto-injected ${file.name}\n${file.content}\n</script>\n</body>`);
        } else {
          finalHtml += `\n<script>\n// Auto-injected ${file.name}\n${file.content}\n</script>`;
        }
      }
    }
  });
  
  return finalHtml;
};
