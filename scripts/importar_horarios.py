"""Importa os três horários Word para uso local, sem alterar os originais.

Uso: python scripts/importar_horarios.py --folder CAMINHO_DOS_DOCUMENTOS
Somente biblioteca padrão. A saída fica em .private/, fora do versionamento.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile
import xml.etree.ElementTree as ET

NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
FILES = [
    ("manha", "Manhã", 6, "HORÁRIO MANHÃ-  27-03-26.docx", "07:00", 45, 20),
    ("tarde", "Tarde e integral", 8, "TARDE-INTEGRAL-27-03-26.docx", "12:00", 50, 20),
    ("noite", "Noite", 5, "HORÁRIO NOTURNO ATUALIZADO 27-03-26.docx", "19:00", 45, 15),
]
GUESSES = {"HA":"Hora-atividade", "HL":"Hora de livre escolha", "HI":"Hora individual",
           "CJ":"Complementação de jornada", "CCH":"Complementação de carga horária",
           "JEIF":"Formação coletiva", "ORG":"Organização", "ING":"Inglês / especialista",
           "***":"Bloqueio ou observação", "ME2":"Módulo especial 2"}
for i in range(1, 6):
    GUESSES[f"M{i}"] = f"Módulo {i}"

def cell_text(cell):
    return " / ".join("".join(n.text or "" for n in p.findall(".//w:t", NS)).strip()
                      for p in cell.findall(".//w:p", NS)
                      if "".join(n.text or "" for n in p.findall(".//w:t", NS)).strip())

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", type=Path, default=Path.home() / "Downloads")
    args = parser.parse_args()
    plan = {"schemaVersion":1, "title":"Horários da escola", "sourcePeriod":"Referência de 27/03/2026",
            "demo":False, "shifts":[], "legend":[], "pending":[], "sources":[]}
    codes = set()
    for slug, label, slots, filename, start, duration, pause in FILES:
        source = args.folder / filename
        with ZipFile(source) as archive:
            root = ET.fromstring(archive.read("word/document.xml"))
        teachers = []
        for ti, table in enumerate(root.findall("w:body/w:tbl", NS), 1):
            rows = table.findall("w:tr", NS)
            header = [cell_text(c) for c in rows[1].findall("w:tc", NS)][1:]
            assert header == [str(i) for _ in range(5) for i in range(1, slots + 1)], f"Cabeçalho inesperado em {filename}"
            for ri, row in enumerate(rows[2:], 3):
                raw_cells = row.findall("w:tc", NS)
                assert len(raw_cells) == slots * 5 + 1
                assert all(c.find("w:tcPr/w:gridSpan", NS) is None and c.find("w:tcPr/w:vMerge", NS) is None for c in raw_cells)
                text = [cell_text(c) for c in raw_cells]
                label_raw, values = text[0], text[1:]
                cells = [values[d * slots:(d + 1) * slots] for d in range(5)]
                codes.update(x for x in values if x and not re.fullmatch(r"\d+[A-Z]+", x))
                teachers.append({"id":f"{slug}-{ti}-{ri}", "label":label_raw,
                                 "cells":cells, "availability":[[any(day)] * slots for day in cells],
                                 "origin":{"document":filename, "table":ti, "row":ri}})
        plan["sources"].append({"name":filename, "sha256":hashlib.sha256(source.read_bytes()).hexdigest()})
        plan["shifts"].append({"id":slug, "label":label, "slots":slots, "teachers":teachers,
                              "timing":{"start":start, "duration":duration, "breakAfter":3, "breakMinutes":pause}})
    plan["legend"] = [{"code":code, "label":GUESSES.get(code, "Atividade a identificar"), "confirmed":False} for code in sorted(codes)]
    pending = [
        ("tempos", "Horários reais e intervalos", "Os relógios exibidos em Regras são hipóteses editáveis. A simulação usa posições numeradas e não calcula minutos de espera."),
        ("eixo-tarde", "Correspondência entre tarde regular e integral", "Hipótese de trabalho: posições iguais na grade da tarde são comparáveis. Confirmar se a primeira aula tem o mesmo horário nas diferentes turmas antes de adotar qualquer encaixe."),
        ("disponibilidade", "Disponibilidade e acúmulo", "Hipótese: cada pessoa pode ocupar qualquer posição dos dias em que aparece algum compromisso no arquivo; dias inteiramente vazios ficam indisponíveis. Ajustar os bloqueios por professor."),
        ("siglas", "Significado e regras das atividades", "As descrições da legenda são hipóteses. Todos os códigos sem formato de turma ficam fixos durante os encaixes, incluindo HA, HL, HI e JEIF."),
        ("identidades", "Identificar os registros realmente ambíguos", "O aplicativo associa variações claras de formatação e grafia. Permanecem para identificação os nomes com mais de uma correspondência possível e as funções sem docente identificado."),
        ("conjunta", "Atuação conjunta na mesma turma", "Hipótese: professores já associados à mesma turma na mesma posição atuam juntos. Esses grupos se movem juntos; não são criadas novas sobreposições de turma."),
        ("carga", "Carga por disciplina e turma para o próximo ano", "A simulação preserva as quantidades registradas em 2026. Falta a matriz de aulas por disciplina, ano e turma para gerar uma grade nova."),
        ("regras", "Regras pedagógicas e de jornada", "Confirmar aulas duplas, limite de aulas seguidas, distribuição semanal, posição das atividades, reuniões coletivas, espaços especiais e deslocamentos entre escolas."),
    ]
    plan["pending"] = [{"id":key, "title":title, "detail":detail, "confirmed":False} for key, title, detail in pending]
    target = Path(__file__).resolve().parents[1] / ".private" / "horarios-iniciais.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Importados {sum(len(s['teachers']) for s in plan['shifts'])} registros de professores em {len(plan['shifts'])} turnos.")
    print("Saída local: .private/horarios-iniciais.json")

if __name__ == "__main__":
    main()
