// Builds the tables mods-eval tasks run against, with the same rows every time. Plain JavaScript, so the harness can
// serve it to connect_mod without a build. Keep it in step with mock/spotfire.yaml.

const REGIONS = ["East", "West", "North", "South", "Central"];
const PRODUCTS = [
    ["Laptop", 900],
    ["Monitor", 250],
    ["Keyboard", 45],
    ["Mouse", 25],
    ["Printer", 180],
    ["Tablet", 400],
    ["Phone", 650],
    ["Headset", 80]
];
// Central has no target, so a join that drops sales without a target shows.
const TARGETS = [
    ["East", 420000],
    ["West", 380000],
    ["North", 300000],
    ["South", 350000]
];
const ROWS = 1200;

function createFixtureTables({ document }) {
    const tables = document.Data.Tables;
    const created = [];
    if (!tables.Contains("Sales")) {
        tables.Add("Sales", salesSource());
        created.push("Sales");
    }
    if (!tables.Contains("Targets")) {
        tables.Add("Targets", targetsSource());
        created.push("Targets");
    }
    console.log(created.length ? `created ${created.join(", ")}` : "the tables exist already");
    for (const name of ["Sales", "Targets"]) {
        const table = tables.Item.get(name);
        const columns = Array.from(table.Columns, (c) => `${c.Name}:${c.DataType.Name}`).join(", ");
        console.log(`${name}: ${table.RowCount} rows; ${columns}`);
    }
    return { created };
}

function salesSource() {
    let seed = 20261106;
    const next = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
    };
    const columns = [
        ["Region", "String"],
        ["Product", "String"],
        ["OrderDate", "Date"],
        ["Quantity", "Int"],
        ["Sales", "Real"],
        ["Cost", "Real"]
    ];
    return stdfSource(columns, (write) => {
        for (let i = 0; i < ROWS; i++) {
            const region = REGIONS[Math.floor(next() * REGIONS.length)];
            const [product, price] = PRODUCTS[Math.floor(next() * PRODUCTS.length)];
            const day = Math.floor(next() * 730);
            const quantity = 1 + Math.floor(next() * 20);
            const sales = Math.round(quantity * price * (0.9 + next() * 0.2) * 100) / 100;
            const cost = Math.round(sales * (0.55 + next() * 0.15) * 100) / 100;
            write([region, product, isoDate(day), String(quantity), String(sales), String(cost)]);
        }
    });
}

function targetsSource() {
    return stdfSource(
        [
            ["Region", "String"],
            ["Target", "Real"]
        ],
        (write) => {
            for (const [region, target] of TARGETS) {
                write([region, String(target)]);
            }
        }
    );
}

/** Days after 2025-01-01, as yyyy-MM-dd. */
function isoDate(day) {
    return new Date(Date.UTC(2025, 0, 1) + day * 86400000).toISOString().slice(0, 10);
}

/** An in-memory STDF text file: a row of column names, a row of types, then the values as text. */
function stdfSource(columns, rows) {
    const stream = new System.IO.MemoryStream();
    const writer = new System.IO.StreamWriter(stream);
    const line = (values) => writer.Write(values.map(escape).join(";") + ";\r\n");
    writer.Write("\\! filetype=Spotfire.DataFormat.Text; version=1.0;\r\n");
    line(columns.map((c) => c[0]));
    line(columns.map((c) => c[1]));
    rows(line);
    writer.Flush();
    stream.Position = 0;
    return new Spotfire.Dxp.Data.Import.StdfFileDataSource(stream);
}

function escape(value) {
    return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");
}

RegisterEntryPoint(createFixtureTables);
