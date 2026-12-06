# Invoice & Receipt Generator

A professional, modern web-based generator for invoices and receipts, built with vanilla JavaScript, HTML, and CSS.

## 🚀 Features

- **Dual Mode**: Easily switch between generating Invoices (`Amount Due`) and Receipts (`PAID` badge & `Amount Paid`).
- **Modern UI**: Clean, responsive design with a live preview and Lucide icons.
- **Dark Mode**: Fully supported dark/light theme toggle with light-paper print output.
- **Split Local Persistence**: Saves your Business Profile (name, logo, contact, payment info) separately from the active document so **New Doc** clears only document fields.
- **Data Portability**: Export your data to JSON and import it later with schema validation.
- **Print Optimized**:
  - Clean PDF output without browser headers/footers (URL, date, etc.).
  - Professional layout designed for A4/Letter printing, even when Dark Mode is active.
- **Tracking Support**: Optional integration with Google Sheets via Apps Script for session and document tracking.
- **Customization**:
  - Upload (and remove) your own business logo with size and format checks.
  - Set custom currency symbols and optional Tax / VAT %.
  - Optional auto-increment for document numbers after Print / Generate.
  - Add shipping, discounts, and personalized notes.

## 🛠️ One-Time Setup

To enable the tracking feature (optional):
1. Open `app.js`.
2. Find the `SHEET_URL` constant.
3. Replace the placeholder URL with your own Google Apps Script Web App URL.
4. Once configured, the setup banner in the app will automatically disappear.

## 📖 How to Use

1. **Enter Details**: Fill in your business information, client details, and itemize your services.
2. **Preview**: See your document update in real-time on the right-hand side.
3. **Save/Print**: Click "Print / PDF" to save your document. The generator is optimized to remove unnecessary browser information from the printout.
4. **Manage Data**:
   - Use **New Doc** to clear the active document while keeping your business profile and logo.
   - Use **Export Data** to save your current setup as JSON.
   - Use **Import Data** to quickly load a previously saved invoice setup.

## 📄 License

MIT License. Feel free to use and modify for your own needs!
