require('dotenv').config();
const API_KEY=process.env.API_KEY;
const { GoogleGenerativeAI } = require("@google/generative-ai");
const fs = require("fs");

// Get your API key from environment variables.
const genAI = new GoogleGenerativeAI(API_KEY);

/**
 * Converts a local file to a GoogleGenerativeAI.Part object for inline data.
 * @param {string} path The path to the file.
 * @param {string} mimeType The mime type of the file.
 * @returns {object} A Part object with inline data.
 */
function fileToGenerativePart(path, mimeType) {
  try {
    return {
      inlineData: {
        data: Buffer.from(fs.readFileSync(path)).toString("base64"),
        mimeType,
      },
    };
  } catch (error) {
    console.error(`Error reading file from path ${path}:`, error);
    throw error;
  }
}

/**
 * Cleans the Gemini API response to extract only the CSV content.
 * @param {string} rawResponse The raw text response from the API.
 * @returns {string} The cleaned CSV data.
 */
function cleanCsvResponse(rawResponse) {
  // The model might wrap the CSV in backticks and a label, e.g., ```csv\n...\n```
  const csvRegex = /```csv\n([\s\S]*?)\n```/;
  const match = rawResponse.match(csvRegex);

  if (match && match[1]) {
    return match[1].trim();
  }

  // If no match, return the raw response, assuming it might be plain CSV
  return rawResponse.trim();
}

async function main() {
  try {
    // Specify the Gemini Flash model
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    // Define the paths to your CSV files
    const csvFilePath1 = "partner.csv";
    const csvFilePath2 = "vendor.csv";

    // Create a prompt that specifically requests the output in CSV format
    const prompt = `
      Analyze the data in the two attached CSV files.
      File 1 contains a list of people that need to be mapped to a list of people in File 2. 
      File 2 most likely has more people than File 1, and the criteria is to make sure every person in File 1 has a suggested mapping found in File 2.
      Your task is to compare these files, find a mapping if possible and generate a new CSV as the output.

      In order to find suggested mappings, you'll be comparing the name, phone number and email fields. 
      For people in File 2, emails are not a unique field, if there is a one-to-one email mapping and the email is not found anywhere else, this most likely means a match.
      If phone number isn't empty for a person in File 2, then you can use that as a field to match upon as well. 
      The most important criteria is the name. The name doesn't have to be an exact match. Ideally it is, but try to find fuzzy matches with the name as well if exact isn't possible. 
      Sometimes prefixes like "Mr." or "Mrs." could be in File 2 and not in File one. Sometimes people have middle names that might be part of file 2 but not file 1. 
      Sometimes they'll have the first name and other characters that don't signify the name but another characteristic, present in file 2 but not in file 1. These would still count as fuzzy matches.


      Using the following metrics, create a confidence rating of a match. Instructions:
      
      1. Never give a 100% confidence rating since its a suggestion. 
      2. Prioritize name over phone and phone over email. 
      3. A fuzzy match on the Name means 60% of the characters match in order. 
      4. If the Name is an exact match and there is a phone number or email match as well, give that a 99% confidence rating.
      5. If the Name is a fuzzy match and there is a phone number or email match as well, give that a 99% confidence rating.
      6. If multiple pepole in file 2 have the same email, give a match on that email a lesser confidence rating. 
      7. If the name is an exact match but there is no phone match and no email match, give that a 80% confidence rating.
      8. If the name is a fuzzy match and there is no phone and email match, give that a 60% confidence rating. 
      9. If the phone number and email, both are a match, give that a 99% confidence rating.
      10. If only the phone number is a match, give that a 60% confidence rating.
      11. If only the email is a match and its no one else has that email in File 2, then give that a 90% match rating

      Remember to keep rule #6 into account every time there is an email match.


    The output CSV should have columns for names, phone numbers and emails for the match from both the file 1 and file 2. 
    It should also have the confidence rating as a column.
    
    For someone in File 1 that has no match, you can say 0% as the confidence interval meaning there is no match. 
    In this case columns associated with name, phone, email from File 2 for this match should be empty.

    Sort the output from from highest confidence rating to lowest confidence rating.
    
    Provide only the CSV content in your response, without any extra text, explanations, or markdown formatting.
    `;

    // Convert local files to Part objects
    console.log("Preparing files for the API call...");
    const fileParts = [
      fileToGenerativePart(csvFilePath1, "text/csv"),
      fileToGenerativePart(csvFilePath2, "text/csv"),
    ];

    // *** THIS IS THE CORRECTED PART ***
    // The prompt and files must all be formatted as Part objects.
    const requestParts = [
      { text: prompt }, // The prompt is wrapped in a text object
      ...fileParts
    ];

    console.log("Sending prompt and files to the Gemini API...");
    // The structure for generateContent is a single array of parts
    const result = await model.generateContent(requestParts);

    const response = result.response;
    const rawText = response.text();
    console.log("\n--- Raw Gemini API Response ---");
    console.log(rawText);

    // Clean the response to get only the CSV data
    const csvOutput = cleanCsvResponse(rawText);

    // Save the CSV response to a file
    const outputFileName = "output.csv";
    fs.writeFileSync(outputFileName, csvOutput);
    console.log(`\n--- CSV response saved to ${outputFileName} ---`);
    console.log("Script finished successfully.");

  } catch (error) {
    // Log the full error for better debugging
    console.error("An error occurred during the API call:", error);
  }
}

main();