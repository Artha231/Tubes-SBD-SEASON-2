/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 16.348773841961854, "KoPercent": 83.65122615803814};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.16348773841961853, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.192, 500, 1500, "GET Pesanan per Pelanggan (FK Index)"], "isController": false}, {"data": [0.0, 500, 1500, "GET Laporan Ringkasan Bulanan"], "isController": false}, {"data": [0.194, 500, 1500, "GET Pesanan Terbaru (Keyset)"], "isController": false}, {"data": [0.194, 500, 1500, "GET Detail Pesanan Acak (PK Lookup)"], "isController": false}, {"data": [0.0, 500, 1500, "GET Pesanan Filter Tanggal"], "isController": false}, {"data": [0.10526315789473684, 500, 1500, "POST Login Analis"], "isController": false}, {"data": [0.0, 500, 1500, "GET Laporan Produk Terlaris"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 1835, 1535, 83.65122615803814, 1.0392370572207048, 0, 37, 0.0, 2.0, 6.0, 15.639999999999873, 94.98912930945232, 135.42492348457395, 22.51608967349104], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["GET Pesanan per Pelanggan (FK Index)", 500, 404, 80.8, 1.8979999999999988, 0, 20, 0.0, 7.0, 10.949999999999989, 16.99000000000001, 51.37162231583273, 85.88291765128942, 12.830664684578238], "isController": false}, {"data": ["GET Laporan Ringkasan Bulanan", 45, 45, 100.0, 0.2888888888888889, 0, 1, 0.0, 1.0, 1.0, 1.0, 9.640102827763496, 10.666246585796914, 1.8640042577120821], "isController": false}, {"data": ["GET Pesanan Terbaru (Keyset)", 500, 403, 80.6, 0.43400000000000044, 0, 17, 0.0, 1.0, 1.0, 2.0, 51.26627704296114, 86.03232258664, 12.02554662667897], "isController": false}, {"data": ["GET Detail Pesanan Acak (PK Lookup)", 500, 403, 80.6, 0.34200000000000025, 0, 12, 0.0, 1.0, 1.0, 2.0, 51.35051864023826, 58.25977104087501, 11.939697641727431], "isController": false}, {"data": ["GET Pesanan Filter Tanggal", 150, 150, 100.0, 0.36666666666666675, 0, 2, 0.0, 1.0, 1.0, 1.490000000000009, 30.921459492888065, 34.212903911564624, 7.217020330859617], "isController": false}, {"data": ["POST Login Analis", 95, 85, 89.47368421052632, 5.126315789473682, 0, 37, 2.0, 25.400000000000006, 34.19999999999999, 37.0, 4.918202526402982, 5.609066398969766, 1.2151418351366743], "isController": false}, {"data": ["GET Laporan Produk Terlaris", 45, 45, 100.0, 0.3333333333333333, 0, 1, 0.0, 1.0, 1.0, 1.0, 9.640102827763496, 10.666246585796914, 2.0052167014781492], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["429/Too Many Requests", 1535, 100.0, 83.65122615803814], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 1835, 1535, "429/Too Many Requests", 1535, "", "", "", "", "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["GET Pesanan per Pelanggan (FK Index)", 500, 404, "429/Too Many Requests", 404, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["GET Laporan Ringkasan Bulanan", 45, 45, "429/Too Many Requests", 45, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["GET Pesanan Terbaru (Keyset)", 500, 403, "429/Too Many Requests", 403, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["GET Detail Pesanan Acak (PK Lookup)", 500, 403, "429/Too Many Requests", 403, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["GET Pesanan Filter Tanggal", 150, 150, "429/Too Many Requests", 150, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["POST Login Analis", 95, 85, "429/Too Many Requests", 85, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["GET Laporan Produk Terlaris", 45, 45, "429/Too Many Requests", 45, "", "", "", "", "", "", "", ""], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
