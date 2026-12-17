"""Traducción inglés → español de las piezas de los instrumentales que el JSON del proveedor no trae
en español (columna espinal y algunos extras). Genera set_name_es.json (nombre EN → nombre ES).
Run: python3 set_name_es.py
"""
import json, re

# Entradas explícitas (nombres exactos tal como vienen del PDF)
EXPLICIT = {
    "AWL": "Punzón", "Aluminium Box": "Caja de aluminio", "HPP Box": "Caja HPP",
    "Bone Curette": "Cureta ósea", "Bone File": "Lima de hueso", "Bone Graft Cage": "Caja intercorporal para injerto óseo",
    "Bone Graft Inserter": "Inserter de injerto óseo", "Bone Grafter": "Portainjerto óseo", "Bone Grafting Device": "Dispositivo de injerto óseo",
    "Bone Hammer": "Martillo óseo", "Brace Screw": "Tornillo de soporte", "Brace Screwdriver": "Destornillador de soporte",
    "Cage Box": "Caja para implantes intercorporales", "Cage Cutter": "Cortador de implantes intercorporales", "Cage Holder": "Portaimplante intercorporal",
    "Cage Holding Forcep": "Pinza portaimplante intercorporal", "Cannulated Countersink with limiter φ": "Avellanador canulado con tope",
    "Cervical Hook": "Gancho cervical", "Compression Forceps": "Pinza de compresión", "Compression Forcep": "Pinza de compresión",
    "Connection for Quick Coupling": "Conector para acoplamiento rápido", "Counter Torque": "Contratuerca de contrapar", "Counter Torque Wrench": "Llave de contrapar",
    "Countertorque for Screw Tab Breaker": "Llave de contrapar para quitatornillos", "Crosslink Clamp": "Pinza de conexión transversal",
    "Crosslink Clamp B": "Pinza de conexión transversal B", "Crosslink Measuring Ruler": "Regla de medición para conexión transversal",
    "Crosslink Screwdriver": "Destornillador para conexión transversal", "Curette": "Cureta", "Curved Implater": "Inserter curvo",
    "Depth Gague 0-40mm": "Medidor de profundidad 0-40 mm", "Distal Radius Locking Plate(can choose specification)": "Placa de radio distal bloqueada (especificación a elegir)",
    "Distracter": "Distractor", "Distractor": "Distractor", "Distraction Forceps": "Pinza de distracción", "Distractor Forcep": "Pinza de distracción",
    "Drill Guider": "Guía de broca", "Driver SW3 .5 Lifting Drill": "Broca elevadora SW3.5", "Dual End Plug Starter": "Introduce-tapones de doble punta",
    "Dual Ends Feeler": "Calibrador de doble punta", "Extender A": "Prolongador A", "Extender B": "Prolongador B", "Feeler": "Calibrador de trayecto",
    "Feeler for Screw Channel Bent": "Calibrador de trayecto curvo", "Feeler for Screw Channel Straight": "Calibrador de trayecto recto",
    "Final Plug Driver": "Destornillador de tapón final", "Final Plug Driver Implant Holder": "Destornillador de tapón final con portaimplante",
    "GBar 7.5mm": "Barra en G 7.5 mm", "GBar 8.5mm": "Barra en G 8.5 mm", "Guide Pin Sleeve Ø1 .5": "Camisa de clavillo guía Ø1.5 mm",
    "Guide Plate": "Placa guía", "Guider": "Guía", "Hammer": "Martillo", "Hand Drill": "Broca de mano",
    "Hex Nut Holder SW2.5": "Portatuerca hexagonal SW2.5", "Hex Screwdriver SW2.5 Long": "Destornillador hexagonal SW2.5 largo",
    "Hex Screwdriver SW2.5 Short": "Destornillador hexagonal SW2.5 corto", "Hexagonal Screwdriver Shaft": "Vástago destornillador hexagonal",
    "Holder": "Portaimplante", "Holding Forcep": "Pinza de sujeción", "Hole Open Forcep": "Pinza abreagujero", "Implant Holder": "Portaimplante",
    "Implant Holder for Reduction Pedicle Screw": "Portaimplante para tornillo pedicular de reducción", "Implant Measure 10-12mm": "Medidor de implante 10-12 mm",
    "Implant Measure 16-18mm": "Medidor de implante 16-18 mm", "Implant Measure 22-25mm": "Medidor de implante 22-25 mm",
    "Implant Measuring Ruler": "Regla medidora de implante", "Implanter": "Inserter de implante", "In-situ Bender, Left": "Dobla-varillas in situ izquierdo",
    "In-situ Bender, Right": "Dobla-varillas in situ derecho", "In-situ Bending Iron Right": "Dobla-varillas in situ derecho",
    "Insert Device for Fixation Pin": "Inserter de clavillo de fijación", "Instruments Tray": "Bandeja de instrumentos",
    "Instruments Tray A": "Bandeja de instrumentos A", "Lateral Tranlator": "Traslador lateral", "Lateral Tranlator Handle": "Mango de traslador lateral",
    "Lateral Translator T-Handle": "Traslador lateral con mango en T", "Location Screw": "Tornillo de localización",
    "Location Screw Screwdriver": "Destornillador para tornillo de localización", "Marking Pin (cylindrical)": "Clavillo marcador (cilíndrico)",
    "Marking Pin (sphere)": "Clavillo marcador (esférico)", "Marking Pin Holder": "Porta-clavillo marcador", "Monoaxial Screwdriver": "Destornillador monoaxial",
    "Monoaxial Screwdriver for Reduction Screw": "Destornillador monoaxial para tornillo de reducción", "Mould Rod Ø3.5": "Molde de varilla Ø3.5 mm",
    "Nerve Dissector": "Disector de nervio", "Nerve Retractor": "Separador de nervio", "Nut Screwdriver": "Destornillador de tuerca", "Osteotome": "Osteótomo",
    "Osteotribe": "Osteotribo", "Parallel Compression Forcep": "Pinza de compresión paralela", "Pedicle Screw Screwdriver": "Destornillador para tornillo pedicular",
    "Peek Cage Holder": "Portaimplante intercorporal PEEK", "Plate Bender": "Dobla-placas", "Plate Holder Forcep": "Pinza portaplaca",
    "Plug Starter": "Introduce-tapones", "Polyaxial Screwdriver": "Destornillador poli axial", "Polyaxial Screwdriver for Reduction Screw": "Destornillador poli axial para tornillo de reducción",
    "Power Grip": "Mango de presión (power grip)", "Probe (Curved)": "Sonda curva", "Probe (Straight)": "Sonda recta", "Protection Sleeve": "Camisa de protección",
    "Pusher Curved": "Empujador curvo", "Pusher Straight": "Empujador recto", "Quick Coupling Rachet Handle": "Mango de carraca con acoplamiento rápido",
    "Quick Coupling Straight Handle": "Mango recto con acoplamiento rápido", "Quick Coupling T-handle": "Mango en T con acoplamiento rápido",
    "RQHAXZ0925 Cannulated Countersink with limiter φ": "Avellanador canulado con tope", "Reamer": "Escariador",
    "Reduction Forcep": "Pinza de reducción", "Reduction Forceps": "Pinza de reducción", "Retractor": "Separador", "Ring Curette 7mm": "Cureta anular 7 mm",
    "Rod Bender": "Dobla-varillas", "Rod Bender 330": "Dobla-varillas 330 mm", "Rod Cutter": "Cortavarillas", "Rod Holder": "Sujetavarillas",
    "Rod Holder Forcep": "Pinza sujetavarillas", "Rod Holder,Long": "Sujetavarillas largo", "Rod Measuring Pliers": "Pinza de medición de varilla",
    "Rod Pusher": "Empujador de varillas", "Rod Rotation Wrench": "Llave de rotación de varilla", "Rod Template": "Plantilla de varilla", "Rod Twist": "Dobla-varillas (twist)",
    "SW2 .5 Lifting Drill": "Broca elevadora SW2.5", "Screw Tab Breaker": "Quitatornillos (separador de cabeza)", "Screw/Hook Holder Forcep": "Pinza portatornillo/portagancho",
    "Screwdriver Hex SW2.5": "Destornillador hexagonal SW2.5", "Screwdriver M9": "Destornillador M9", "Screwdriver SW4.0": "Destornillador SW4.0",
    "Screwdriver Shaft,Stardrive": "Vástago destornillador Stardrive", "Screwdriver Sleeve": "Camisa de destornillador",
    "Screws T Quick Coupling Handle": "Mango en T con acoplamiento rápido para tornillos", "Self-centering Bone Hold Forcep": "Pinza autocentrante para sujeción ósea",
    "Set Screwdrive": "Destornillador de fijación (set screw)", "Side Curette 6mm": "Cureta lateral 6 mm", "Side Curette 8mm": "Cureta lateral 8 mm",
    "Sleeve1": "Camisa 1", "Sleeve2": "Camisa 2", "Sleeve3": "Camisa 3", "Sliding Hammer": "Martillo deslizante", "Small Head Drill Sleeve Ø2.8": "Camisa de broca cabeza pequeña Ø2.8 mm",
    "Spreader": "Separador (divulsor)", "Stardrive Screwdriver Shaft": "Vástago destornillador Stardrive", "Straight Implanter": "Inserter recto",
    "T-handle": "Mango en T", "T-handle Quick Coupling": "Mango en T con acoplamiento rápido", "TQuick Coupling T-Handle": "Mango en T con acoplamiento rápido",
    "Tap with Stopper": "Macho con tope", "Torque Handle 1 .5N.m": "Mango de torque 1.5 N·m", "Torque limiter": "Limitador de torque",
    "Torque limiter T-handle": "Limitador de torque con mango en T", "Trail Holder": "Porta-probadores", "XISIcrewdriver Core for Lag Screw": "Destornillador para tornillo de lag (core)",
    "XSScursewen, sSiWon4 R.5od for Locking": "Llave de varilla SW4.5 para bloqueo", "4Pin Sleeve φ3.2/φ14": "Camisa de broca φ3.2/φ14",
    "4S.c0r/eφw1 .H2older": "Portatornillo 4.0/φ1.2",
    "Cannulated Countersink with limiter φ 1": "Avellanador canulado con tope φ1.2",
    "RQZMDDZ42 φL1o1ck/φin8g Screw Drill Sleeve, φ8/φ 2": "Camisa de broca para tornillo de bloqueo φ8/φ1.2",
    "Drill Sleeve Ø4 .3": "Camisa de broca Ø4.3 mm", "Tap": "Macho de rosca",
    "XSScursepwen, sSiWon4 R.5od for Locking": "Llave de varilla SW4.5 para bloqueo",
    "φL1o1ck/φin8g Screw Drill Sleeve, φ8/φ 2": "Camisa de broca para tornillo de bloqueo φ8/φ1.2",
    "Cannulated Countersink with limiter φ 1": "Avellanador canulado con tope", "Distal Radius Locking Plate": "Placa de radio distal bloqueada",
}

# Familias con tamaño: (patrón, plantilla)
FAMILIES = [
    (r"^Toothed Retractor Blade (.+)$", "Hoja de separador dentada {0}"),
    (r"^Retractor Blade Blunt (.+)$", "Hoja de separador roma {0}"),
    (r"^Retractor Blade Curved (.+)$", "Hoja de separador curva {0}"),
    (r"^Curette (\d+mm) Left$", "Cureta {0} izquierda"),
    (r"^Curette (\d+mm) Right$", "Cureta {0} derecha"),
    (r"^Flat Reamer (.+)$", "Escariador plano {0}"),
    (r"^Reamer (.+)$", "Escariador {0}"),
    (r"^Tap Ø(.+)$", "Macho de rosca Ø{0}"),
    (r"^Tap (\d+)$", "Macho de rosca {0}"),
    (r"^Drill Bit Ø(.+)$", "Broca Ø{0}"),
    (r"^Drill Sleeve Ø(.+)$", "Camisa de broca Ø{0}"),
    (r"^Guide Wire, with Flat Tip (.+)$", "Alambre guía de punta plana {0}"),
    (r"^Guide Wire, with Sharp Tip (.+)$", "Alambre guía de punta aguda {0}"),
    (r"^Double Drill Guide (.+)$", "Guía de broca doble {0}"),
    (r"^Trail (.+)$", "Probador {0}"),
    (r"^Trial (L\d+|S\d+|\d.*)$", "Probador de medida {0}"),
    (r"^Pressure (.+)$", "Probador de altura (presión) {0}"),
]


def translate(name: str) -> str:
    n = re.sub(r"\s+", " ", name).strip()
    if n in EXPLICIT:
        return EXPLICIT[n]
    for pat, tpl in FAMILIES:
        m = re.match(pat, n, flags=re.I)
        if m:
            arg = m.group(1).replace(" ", "")
            arg = re.sub(r"^φ|^Φ", "φ", arg).replace("*", "×")
            return tpl.format(arg).replace("mm", " mm").replace("  mm", " mm")
    return ""


def main():
    names = json.load(open("/tmp/untr.json"))
    out, missing = {}, []
    for n in names:
        t = translate(n)
        if t:
            out[n] = t
        else:
            missing.append(n)
    json.dump(out, open("/home/ubuntu/catalog/set_name_es.json", "w"), ensure_ascii=False, indent=1)
    print("traducidos", len(out), "| faltan", len(missing))
    for m in missing:
        print("  ", m)


if __name__ == "__main__":
    main()
