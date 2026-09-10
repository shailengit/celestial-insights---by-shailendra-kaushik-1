import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas'; // Still needed for charts
import { HoroscopeData, CompatibilityData } from '../types';

// PDF Constants
const MARGIN = 15; // mm
const PAGE_HEIGHT = 297; // A4 height mm
const PAGE_WIDTH = 210; // A4 width mm
const CONTENT_WIDTH = PAGE_WIDTH - (MARGIN * 2);
const LINE_HEIGHT_SCALE = 1.2; // Spacing factor

export class PdfGenerator {
    private pdf: jsPDF;
    private currentY: number;
    private isVedic: boolean;

    constructor(isVedic: boolean) {
        this.isVedic = isVedic;
        this.pdf = new jsPDF('p', 'mm', 'a4');
        this.currentY = MARGIN;

        // Set default font
        this.pdf.setFont("helvetica", "normal");
    }

    // --- Core Text Helpers ---

    private checkPageBreak(neededHeight: number) {
        if (this.currentY + neededHeight > PAGE_HEIGHT - MARGIN) {
            this.pdf.addPage();
            this.currentY = MARGIN;
            return true;
        }
        return false;
    }

    private addHeader(text: string, size: number = 16) {
        this.checkPageBreak(15);
        this.pdf.setFont("helvetica", "bold");
        this.pdf.setFontSize(size);
        // Color
        if (this.isVedic) this.pdf.setTextColor(146, 64, 14); // amber-800
        else this.pdf.setTextColor(49, 46, 129); // indigo-900

        this.pdf.text(text, MARGIN, this.currentY);
        this.currentY += (size * 0.5); // Advance Y

        // Reset
        this.pdf.setFont("helvetica", "normal");
        this.pdf.setTextColor(0, 0, 0);
    }

    private addSubHeader(text: string) {
        this.checkPageBreak(10);
        this.currentY += 5;
        this.pdf.setFont("helvetica", "bold");
        this.pdf.setFontSize(12);
        this.pdf.setTextColor(60, 60, 60);
        this.pdf.text(text, MARGIN, this.currentY);
        this.currentY += 7;
        this.pdf.setFont("helvetica", "normal");
        this.pdf.setTextColor(0, 0, 0);
    }

    private addParagraph(text: string, size: number = 10, color: string = '#000000') {
        if (!text) return;
        this.pdf.setFontSize(size);
        this.pdf.setTextColor(color);

        // Calculate lines
        const lines = this.pdf.splitTextToSize(text, CONTENT_WIDTH);
        const blockHeight = lines.length * size * 0.3527 * LINE_HEIGHT_SCALE; // pt to mm approx

        this.checkPageBreak(blockHeight);

        this.pdf.text(lines, MARGIN, this.currentY);
        this.currentY += blockHeight + 3; // + spacing
    }

    private addKeyValuePair(key: string, value: string) {
        this.checkPageBreak(7);
        this.pdf.setFont("helvetica", "bold");
        this.pdf.setFontSize(10);
        this.pdf.text(`${key}:`, MARGIN, this.currentY);

        const keyWidth = this.pdf.getTextWidth(`${key}:`);
        this.pdf.setFont("helvetica", "normal");
        this.pdf.text(value, MARGIN + keyWidth + 2, this.currentY);

        this.currentY += 6;
    }

    // --- Graphic Helpers ---

    private async addChartImage(elementId: string, heightMM: number = 100) {
        const el = document.getElementById(elementId);
        if (!el) {
            console.warn(`Chart element ${elementId} not found`);
            return;
        }

        this.checkPageBreak(heightMM + 10);
        this.currentY += 5; // Spacing before

        try {
            const canvas = await html2canvas(el, {
                scale: 3, // High res
                useCORS: true,
                logging: false,
                backgroundColor: this.isVedic ? '#ffffff' : '#f0f9ff' // Clean bg
            });

            const imgData = canvas.toDataURL('image/jpeg', 0.95);

            // precise centering
            const ratio = canvas.width / canvas.height;
            const finalWidth = Math.min(CONTENT_WIDTH, heightMM * ratio);
            const finalHeight = finalWidth / ratio;
            const xOffset = MARGIN + (CONTENT_WIDTH - finalWidth) / 2;

            this.pdf.addImage(imgData, 'JPEG', xOffset, this.currentY, finalWidth, finalHeight);
            this.currentY += finalHeight + 10;

        } catch (e) {
            console.error("Failed to capture chart", e);
            this.addParagraph("[Chart could not be generated]", 10, "#ff0000");
        }
    }

    // --- Generators ---

    public async generateHoroscopePdf(data: HoroscopeData) {
        // Title Page
        this.addHeader(`Natal Chart for ${data.name}`, 24);
        this.addParagraph(`${data.location}`, 12, '#666666');
        this.currentY += 10;

        this.addParagraph("Your Cosmic Identity", 14);
        this.addKeyValuePair("Sun Sign", data.sunSign);
        this.addKeyValuePair("Moon Sign", data.moonSign);
        this.addKeyValuePair("Ascendant", data.ascendantSign);
        if (this.isVedic && data.moonNakshatra) {
            this.addKeyValuePair("Nakshatra", `${data.moonNakshatra.name} (Pada ${data.moonNakshatra.pada})`);
        }
        this.currentY += 10;

        // Life Strategy
        if (data.lifeManeuverGuidance) {
            this.addSubHeader("Strategic Life Guidance");
            this.pdf.setFont("helvetica", "bold");
            this.addParagraph("Critical Focus:", 10);
            this.pdf.setFont("helvetica", "normal");
            this.addParagraph(data.lifeManeuverGuidance.focusArea);

            this.currentY += 2;
            this.pdf.setFont("helvetica", "bold");
            this.addParagraph("Actionable Strategy:", 10);
            this.pdf.setFont("helvetica", "italic");
            this.addParagraph(data.lifeManeuverGuidance.actionableAdvice);
        }

        // Visual Charts
        // Ensure we are on a new page for the big chart
        this.pdf.addPage();
        this.currentY = MARGIN;

        this.addHeader("Birth Chart", 16);
        await this.addChartImage('chart-main-visual', 120);

        if (this.isVedic && data.d9Chart) {
            this.checkPageBreak(120);
            this.addSubHeader("Navamsa (D-9) Chart");
            await this.addChartImage('chart-d9-visual', 100);
        }

        // Planetary Data Table
        this.pdf.addPage();
        this.currentY = MARGIN;
        this.addHeader("Planetary Details");

        // Draw simple table manually
        const colWidth = CONTENT_WIDTH / 3;
        this.pdf.setFont("helvetica", "bold");
        this.pdf.text("Planet", MARGIN, this.currentY);
        this.pdf.text("Sign", MARGIN + colWidth, this.currentY);
        this.pdf.text("Deg", MARGIN + colWidth * 2, this.currentY);

        this.currentY += 6;
        this.pdf.line(MARGIN, this.currentY - 2, MARGIN + CONTENT_WIDTH, this.currentY - 2);

        this.pdf.setFont("helvetica", "normal");
        data.planetaryPositions.forEach(p => {
            this.pdf.text(p.planet, MARGIN, this.currentY);
            this.pdf.text(p.sign, MARGIN + colWidth, this.currentY);
            if (p.degrees) this.pdf.text(p.degrees.toString(), MARGIN + colWidth * 2, this.currentY);
            this.currentY += 6;
        });

        // Analysis
        this.currentY += 10;
        this.addHeader("Character Analysis");
        this.addSubHeader("Core Traits");
        this.addParagraph(data.characterAnalysis.coreTraits);
        this.addSubHeader("Strengths");
        this.addParagraph(data.characterAnalysis.strengths);
        this.addSubHeader("Challenges");
        this.addParagraph(data.characterAnalysis.challenges);

        // Forecasts
        this.pdf.addPage();
        this.currentY = MARGIN;
        this.addHeader("Yearly Forecast");

        data.yearlyForecasts.forEach(forecast => {
            this.checkPageBreak(50);
            this.addSubHeader(`Year: ${forecast.year}`);
            this.addKeyValuePair("Health", forecast.health);
            this.addKeyValuePair("Finance", forecast.finance);
            this.addKeyValuePair("Relationship", forecast.familyLife);
            this.currentY += 5;
        });

        // Save
        this.pdf.save(`${data.name}_Celestial_Report.pdf`);
    }

    public async generateCompatibilityPdf(data: CompatibilityData) {
        // Title
        this.addHeader("Compatibility Match", 24);
        this.currentY += 5;

        // Names
        this.pdf.setFontSize(14);
        this.pdf.text(`${data.person1.name}  &  ${data.person2.name}`, MARGIN, this.currentY);
        this.currentY += 10;

        // Score Graphic
        this.addSubHeader(`Match Score: ${data.overallScore}%`);
        await this.addChartImage('compatibility-score-ring', 80);

        if (data.vedicSpecifics?.gunMilanScore) {
            this.addParagraph(`Gun Milan: ${data.vedicSpecifics.gunMilanScore} Points`, 12);
        }
        this.currentY += 10;

        this.addSubHeader("The Verdict");
        this.pdf.setFont("helvetica", "italic");
        this.addParagraph(`"${data.verdict}"`, 11);
        this.pdf.setFont("helvetica", "normal");

        // Areas
        this.pdf.addPage();
        this.currentY = MARGIN;
        this.addHeader("Detailed Analysis");

        Object.entries(data.compatibilityAreas).forEach(([key, area]) => {
            const title = key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
            this.addSubHeader(`${title} (${area.score}%)`);
            this.addParagraph(area.analysis);
        });

        // Strengths & Challenges
        this.pdf.addPage();
        this.currentY = MARGIN;
        this.addHeader("Dynamics");

        this.addSubHeader("Strengths");
        data.strengths.forEach(s => this.addParagraph(`• ${s}`));

        this.currentY += 5;
        this.addSubHeader("Challenges");
        data.challenges.forEach(c => this.addParagraph(`• ${c}`));

        this.pdf.save(`Compatibility_${data.person1.name}_${data.person2.name}.pdf`);
    }
}
