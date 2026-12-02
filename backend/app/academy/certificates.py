from io import BytesIO

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas

from app.core.config import get_settings


def certificate_pdf(credential, version):
    out = BytesIO()
    width, height = landscape(A4)
    page = Canvas(out, pagesize=(width, height))
    page.setTitle("PyLake Academy | " + credential.title)
    page.setFillColor(HexColor("#f5f4ed"))
    page.rect(0, 0, width, height, fill=1, stroke=0)
    page.setFillColor(HexColor("#1e6754"))
    page.rect(0, height - 14, width, 14, fill=1, stroke=0)
    page.setFont("Helvetica-Bold", 16)
    page.drawString(52, height - 72, "PyLake Academy")
    page.setFillColor(HexColor("#172b26"))
    page.setFont("Times-Roman", 38)
    page.drawString(52, height - 153, "Certificate of Completion")
    page.setFont("Helvetica", 13)
    page.drawString(54, height - 201, "Awarded to")
    name = credential.recipient
    size = min(35, (width - 108) * 35 / max(1, stringWidth(name, "Helvetica-Bold", 35)))
    page.setFont("Helvetica-Bold", size)
    page.drawString(52, height - 250, name)
    page.setFont("Helvetica", 13)
    page.drawString(
        54,
        height - 291,
        "For completing the lessons, SQL exercise, pipeline lab and assessment in",
    )
    page.setFont("Times-Bold", 25)
    page.drawString(52, height - 330, credential.title)
    page.setStrokeColor(HexColor("#a6c1b6"))
    page.line(52, 171, width - 52, 171)
    page.setFont("Helvetica", 12)
    page.drawString(54, 130, "Issued " + credential.issued_at.strftime("%d %B %Y"))
    page.setFont("Helvetica", 10)
    page.drawString(345, 130, f"Curriculum version {version}")
    page.drawString(54, 108, "Credential ID  " + str(credential.id))
    page.drawString(
        54, 75, "Scan to check the issuer record when public verification is enabled."
    )
    url = (
        get_settings().academy_public_url.rstrip("/")
        + "/verify/certificate/"
        + str(credential.id)
    )
    qr = QrCodeWidget(url)
    x, y, right, top = qr.getBounds()
    drawing = Drawing(96, 96, transform=[96 / (right - x), 0, 0, 96 / (top - y), 0, 0])
    drawing.add(qr)
    renderPDF.draw(drawing, page, width - 147, 53)
    page.linkURL(url, (width - 147, 53, width - 51, 149), relative=0)
    page.showPage()
    page.save()
    return out.getvalue()
